/**
 * Assessments of both kinds, as recruiters see them: their company's custom ones, and the curated
 * ones they choose for a job and edit copies of (models/assessments/edits.ts). The curated ones
 * our admins manage are `curated` (models/assessments/curated.ts), the candidates' submissions
 * `submissions` (models/assessments/submissions.ts), and what evaluating them found `evaluations`
 * (models/assessments/evaluations.ts).
 */

import { type AssessmentId, AssessmentIdSchema, newAssessmentId, type OrgId } from "@xhire/common";
import { type Expression, type ExpressionBuilder, type SqlBool, sql } from "kysely";
import { z } from "zod";

import { cutPage, decodeCursor, filterAfter, type OrderKeys, sortBy } from "@/cursor";
import { db, expr, hasWords, rowid, type Tables } from "@/db";
import { Curated } from "@/models/assessments/curated";
import { type Edit, editBatch } from "@/models/assessments/edits";
import { Evaluations } from "@/models/assessments/evaluations";
import { Submissions } from "@/models/assessments/submissions";
import {
	type JobTerms,
	rankOf,
	SuggestionCursorSchema,
	wantedWords,
} from "@/models/assessments/suggestions";
import { editDraft, type JobScope } from "@/models/drafts";
import {
	type Assessment,
	AssessmentPatchSchema,
	AssessmentSchema,
	type AssessmentSummary,
	AssessmentSummarySchema,
	type NewCustomAssessment,
	NewCustomAssessmentSchema,
	SUMMARY_COLUMNS,
} from "@/schemas/assessments";
import { CursorSchema, type Page } from "@/schemas/page";

/**
 * What an organization can read: what it can choose, and a curated one taken back to a draft that
 * one of its jobs still uses, so the job keeps it.
 */
export function visibleTo(orgId: OrgId): Expression<SqlBool> {
	return expr.or([
		listedTo(orgId),
		expr.exists(
			expr
				.selectFrom("jobs")
				.select("jobs.id")
				.whereRef("jobs.assessmentId", "=", "assessments.id")
				.where("jobs.orgId", "=", orgId),
		),
	]);
}

/** What an organization can choose for a job: its custom ones and the published curated ones. */
export function listedTo(orgId: OrgId): Expression<SqlBool> {
	return expr.or([
		expr("assessments.orgId", "=", orgId),
		expr.and([
			expr("assessments.kind", "=", "curated"),
			expr("assessments.status", "=", "published"),
		]),
	]);
}

/**
 * The text a search looks for its words in: an assessment's title, focus, category and tags (JSON
 * text), in lower case: "api rate limiter per-client limits … backend ["rest-api"]".
 */
const SEARCHED = sql<string>`lower(title || ' ' || focus || ' ' || coalesce(category, '') || ' ' || tags)`;

/** Where a page of the library ends, as its cursor keeps it (see LIBRARY_KEYS). */
const LibraryCursorSchema = z.strictObject({
	curated: z.union([z.literal(0), z.literal(1)]),
	createdAt: z.int(),
	id: AssessmentIdSchema,
});

/**
 * searchLibrary()'s order, key by key, each ascending; a later key only orders assessments the keys
 * before it tie on. Each matches a field of the cursor (LibraryCursorSchema), in this order:
 *   curated    kind = 'curated'   0 for the company's own, 1 for ours: its own first
 *   createdAt  -created_at        the newest first, as the negated time ascends
 *   id         id                 breaks ties, so every assessment has one place
 */
const LIBRARY_KEYS: OrderKeys = [sql`kind = 'curated'`, sql`-created_at`, sql`id`];

/**
 * listSuggested()'s order, key by key, each ascending: an assessment's rank for the job (rankOf),
 * the higher first, so each is negated; then, among equals, the newest first and the id. Each
 * matches a field of the cursor (SuggestionCursorSchema), in this order.
 *   own 1, matches 2 → (-1, -2, …) comes before own 1, matches 1 → (-1, -1, …)
 */
function suggestionKeys(rank: ReturnType<typeof rankOf>): OrderKeys {
	return [
		sql`-${rank.own}`,
		sql`-(${rank.matches})`,
		sql`-${rank.fits}`,
		sql`-${rank.worth}`,
		sql`-created_at`,
		sql`id`,
	];
}

/**
 * The summary in a row read with more than it (the keys of its place in an order): its summary
 * columns alone, parsed.
 *   { id, kind, title, …, createdAt: 900, matches: 2 } → { id, kind, title, … }
 */
function summaryOf(row: Record<(typeof SUMMARY_COLUMNS)[number], unknown>): AssessmentSummary {
	return AssessmentSummarySchema.parse(
		Object.fromEntries(SUMMARY_COLUMNS.map((column) => [column, row[column]])),
	);
}

/**
 * Every assessment, curated and custom, and the candidates' submissions with what evaluating them
 * found: models.assessments.readOrgAssessment(...), .curated.add(...), .submissions.assign(...),
 * .evaluations.save(...).
 */
export class Assessments {
	/** The curated assessments, as our admins manage them. */
	readonly curated = new Curated();

	/** The candidates' submissions for their job's assessment. */
	readonly submissions = new Submissions();

	/** What evaluating the candidates' submissions found. */
	readonly evaluations = new Evaluations();

	/** A custom assessment made from scratch, with no tags or checks yet. */
	async create(assessment: NewCustomAssessment): Promise<Assessment> {
		const parsed = NewCustomAssessmentSchema.parse(assessment);
		const now = Date.now();
		const row = await db
			.insertInto("assessments")
			.values({
				id: newAssessmentId(),
				kind: "custom",
				orgId: parsed.orgId,
				createdBy: parsed.createdBy,
				title: parsed.title,
				focus: parsed.focus,
				instructions: parsed.instructions ?? null,
				durationMinutes: parsed.durationMinutes ?? null,
				tags: JSON.stringify([]),
				rubric: JSON.stringify([]),
				createdAt: now,
				updatedAt: now,
			})
			.returningAll()
			.executeTakeFirst();
		return AssessmentSchema.parse(row);
	}

	/** An assessment the organization can read (see visibleTo); null otherwise. */
	async readOrgAssessment(orgId: OrgId, id: AssessmentId): Promise<Assessment | null> {
		const row = await db
			.selectFrom("assessments")
			.selectAll()
			.where("id", "=", id)
			.where(visibleTo(orgId))
			.executeTakeFirst();
		return row === undefined ? null : AssessmentSchema.parse(row);
	}

	/**
	 * What the organization can choose from: its custom ones, then the published curated ones,
	 * each newest first.
	 */
	async listLibrary(orgId: OrgId): Promise<AssessmentSummary[]> {
		const rows = await db
			.selectFrom("assessments")
			.select(SUMMARY_COLUMNS)
			.where(listedTo(orgId))
			.orderBy(sql`kind = 'curated'`)
			.orderBy("createdAt", "desc")
			.orderBy(rowid, "desc")
			.execute();
		return z.array(AssessmentSummarySchema).parse(rows);
	}

	/**
	 * A page of what the organization can choose from whose title, focus, category or tags hold
	 * every word of the query (in any case: "rate LIMITER" finds "API rate limiter"), its own first,
	 * each newest first (LIBRARY_KEYS), up to `limit`: the first with `after` null, then each after
	 * the cursor the one before it gave (schemas/page.ts).
	 */
	async searchLibrary({
		orgId,
		query,
		limit,
		after,
	}: {
		orgId: OrgId;
		query: string;
		limit: number;
		after: string | null;
	}): Promise<Page<AssessmentSummary>> {
		/** Where the page starts: after the place the cursor keeps; at the first without one. */
		const from =
			after === null ? null : decodeCursor(LibraryCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("assessments")
			.select([...SUMMARY_COLUMNS, "createdAt"])
			.where(listedTo(orgId))
			.where(hasWords(SEARCHED, query))
			.$call((search) => {
				if (from === null) return search;
				return search.where(filterAfter(LIBRARY_KEYS, [from.curated, -from.createdAt, from.id]));
			})
			.$call(sortBy(LIBRARY_KEYS))
			.limit(limit + 1)
			.execute();
		const page = cutPage({
			rows,
			limit,
			readKeys: ({ kind, createdAt, id }) => ({
				curated: kind === "curated" ? 1 : 0,
				createdAt,
				id,
			}),
		});
		return { items: page.items.map(summaryOf), next: page.next };
	}

	/**
	 * A page of what the organization can choose from that fits the job, the best first (rankOf),
	 * up to `limit`: the first with `after` null, then each after the cursor the one before it gave.
	 * None for a job whose role and skills hold no word to match yet.
	 */
	async listSuggested({
		orgId,
		job,
		limit,
		after,
	}: {
		orgId: OrgId;
		job: JobTerms;
		limit: number;
		after: string | null;
	}): Promise<Page<AssessmentSummary>> {
		if (wantedWords(job).length === 0) return { items: [], next: null };
		const rank = rankOf(job);
		const keys = suggestionKeys(rank);

		/** Where the page starts: after the place the cursor keeps; at the best fit without one. */
		const from =
			after === null ? null : decodeCursor(SuggestionCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("assessments")
			.select([
				...SUMMARY_COLUMNS,
				"createdAt",
				rank.own.as("own"),
				sql<number>`${rank.matches}`.as("matches"),
				rank.fits.as("fits"),
				rank.worth.as("worth"),
			])
			.where(listedTo(orgId))
			.where(sql<SqlBool>`${rank.matches} > 0`)
			.$call((query) => {
				if (from === null) return query;
				const { own, matches, fits, worth, createdAt, id } = from;
				return query.where(filterAfter(keys, [-own, -matches, -fits, -worth, -createdAt, id]));
			})
			.$call(sortBy(keys))
			.limit(limit + 1)
			.execute();
		const page = cutPage({
			rows,
			limit,
			readKeys: ({ own, matches, fits, worth, createdAt, id }) => ({
				own,
				matches,
				fits,
				worth,
				createdAt,
				id,
			}),
		});
		return { items: page.items.map(summaryOf), next: page.next };
	}

	/**
	 * Edits the assessment of the organization's draft, as models/assessments/edits.ts describes,
	 * and returns it as it then stands. When the draft or its assessment changed between the read
	 * and the write, the edit runs again against what it then finds. Null when the organization
	 * has no draft with this id using an assessment, or the draft kept changing.
	 */
	async edit(edit: Edit): Promise<Assessment | null> {
		const patch = AssessmentPatchSchema.parse(edit.patch);
		return editDraft({
			empty: Object.keys(patch).length === 0,
			source: () => this.readDraftAssessment(edit),
			batchOver: (source) => editBatch({ edit, patch, source }),
			get: (id) => this.readOrgAssessment(edit.orgId, id),
		});
	}

	/**
	 * Points the draft back at the curated assessment its custom one was copied from; the custom
	 * one stays the company's. Null when the organization has no draft with this id using one of
	 * its custom assessments copied from a curated one.
	 */
	async restoreCurated({ orgId, jobId }: JobScope): Promise<Assessment | null> {
		/** The curated one the draft's assessment was copied from, when it is the company's own. */
		const basedOn = (eb: ExpressionBuilder<Tables, "jobs">) =>
			eb
				.selectFrom("assessments")
				.select("basedOn")
				.whereRef("assessments.id", "=", "jobs.assessmentId")
				.where("assessments.orgId", "=", orgId);
		const row = await db
			.updateTable("jobs")
			.set((eb) => ({ assessmentId: basedOn(eb), updatedAt: Date.now() }))
			.where("id", "=", jobId)
			.where("orgId", "=", orgId)
			.where("status", "=", "draft")
			.where((eb) => eb(basedOn(eb), "is not", null))
			.returning("assessmentId")
			.executeTakeFirst();
		if (row === undefined || row.assessmentId === null) return null;
		return this.readOrgAssessment(orgId, AssessmentIdSchema.parse(row.assessmentId));
	}

	/** The assessment the organization's draft uses; null for no draft or no assessment. */
	private async readDraftAssessment({ orgId, jobId }: JobScope): Promise<Assessment | null> {
		const row = await db
			.selectFrom("jobs")
			.innerJoin("assessments", "assessments.id", "jobs.assessmentId")
			.selectAll("assessments")
			.where("jobs.id", "=", jobId)
			.where("jobs.orgId", "=", orgId)
			.where("jobs.status", "=", "draft")
			.executeTakeFirst();
		return row === undefined ? null : AssessmentSchema.parse(row);
	}
}
