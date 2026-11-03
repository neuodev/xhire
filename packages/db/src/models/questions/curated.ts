/**
 * Our own questions (no organization's), managed in /admin. Each is a draft until published, and
 * only published ones reach recruiters (see listedTo). A job keeps one that goes back to a draft,
 * and a published job has its own copy (see Jobs.publish), so edits never reach it. An admin's
 * edit marks one as edited, so indexing leaves it as it is (see Questions.upsert).
 */

import { newQuestionId, type QuestionId } from "@xhire/common";
import { type Expression, type SqlBool, sql } from "kysely";
import { z } from "zod";

import { db, expr } from "@/db";
import { matching, ofDifficulty, onPage, pageOf, topicsOf } from "@/models/questions";
import {
	type CuratedQuestion,
	type CuratedQuestionFilters,
	CuratedQuestionFiltersSchema,
	type CuratedQuestionPage,
	type CuratedQuestionPatch,
	CuratedQuestionPatchSchema,
	type CuratedQuestionPublishResult,
	CuratedQuestionSchema,
	CuratedQuestionSummarySchema,
	missingOf,
	type QuestionStatus,
	type QuestionUsage,
} from "@/schemas/questions";

/** Each status's count, as list() reads it. */
const CountsSchema = z.strictObject({ draft: z.number(), published: z.number() });

/** The jobs one of ours reaches, as usage() counts them. */
const UsageSchema = z.strictObject({ drafts: z.number(), published: z.number() });

/** A question of ours: one of no organization. */
const OURS = expr("questions.orgId", "is", null);

/** The columns the admin's list reads. */
const SUMMARY_COLUMNS = CuratedQuestionSummarySchema.keyof().options;

/** An admin's edit as it is stored: whatever the patch sets, with no defaults. */
type Edit = z.output<typeof CuratedQuestionPatchSchema>;

/** A new draft of ours: a patch, empty where it sets nothing. */
const { shape } = CuratedQuestionPatchSchema;
const NewDraftSchema = CuratedQuestionPatchSchema.extend({
	title: shape.title.unwrap().default(""),
	statement: shape.statement.unwrap().default(""),
	tags: shape.tags.unwrap().default([]),
});

/**
 * Whether the edit empties text a published one needs.
 *   { title: "" } → true;  { statement: "" } → true;  { solution: "" } → false
 */
function empties({ title, statement }: Edit): boolean {
	return [title, statement].some((value) => value?.length === 0);
}

/**
 * An edit as columns: its topics as the JSON text the table stores, and an emptied solution as
 * none.
 *   { tags: ["Array"], solution: "" } → { tags: '["Array"]', solution: null }
 */
function columnsOf<Fields extends Edit>({ tags, solution, ...fields }: Fields) {
	return {
		...fields,
		tags: tags === undefined ? undefined : JSON.stringify(tags),
		solution: solution === "" ? null : solution,
	};
}

/** The one of ours with this status; every one for null. */
function ofStatus(status: QuestionStatus | null): Expression<SqlBool> {
	if (status === null) return expr.lit(true);
	return expr("questions.status", "=", status);
}

/** A row read as one of ours; null for none. */
function oursOrNull(row: unknown): CuratedQuestion | null {
	return row === undefined ? null : CuratedQuestionSchema.parse(row);
}

export class CuratedQuestions {
	/** One of ours, whole; null for none, or a company's. */
	async get(id: QuestionId): Promise<CuratedQuestion | null> {
		const row = await db
			.selectFrom("questions")
			.selectAll()
			.where("id", "=", id)
			.where(OURS)
			.executeTakeFirst();
		return oursOrNull(row);
	}

	/**
	 * A page of ours matching the filters, by number, custom ones last; and each status's count
	 * under the other filters, so the counts stay put whichever status is picked.
	 */
	async list(filters: CuratedQuestionFilters): Promise<CuratedQuestionPage> {
		const { status, difficulty, page: wanted } = CuratedQuestionFiltersSchema.parse(filters);
		const scope = expr.and([OURS, matching(filters), ofDifficulty(difficulty)]);
		const counts = CountsSchema.parse(
			await db
				.selectFrom("questions")
				.select([
					sql<number>`coalesce(sum(status = 'draft'), 0)`.as("draft"),
					sql<number>`coalesce(sum(status = 'published'), 0)`.as("published"),
				])
				.where(scope)
				.executeTakeFirst(),
		);
		const total = status === null ? counts.draft + counts.published : counts[status];
		const { page, pages } = pageOf(total, wanted);

		const rows = await onPage(
			db.selectFrom("questions").select(SUMMARY_COLUMNS).where(scope).where(ofStatus(status)),
			page,
		).execute();
		return {
			questions: z.array(CuratedQuestionSummarySchema).parse(rows),
			total,
			page,
			pages,
			counts,
		};
	}

	/** Every topic of ours, drafts' included (see topicsOf). */
	topics(): Promise<string[]> {
		return topicsOf(OURS);
	}

	/** The drafts using one of ours, and the published jobs using it or a copy of it. */
	async usage(id: QuestionId): Promise<QuestionUsage> {
		const copies = db.selectFrom("questions").select("id").where("basedOn", "=", id);
		const row = await db
			.selectFrom("jobs")
			.select([
				sql<number>`coalesce(sum(status = 'draft' AND question_id = ${id}), 0)`.as("drafts"),
				sql<number>`coalesce(sum(status <> 'draft'), 0)`.as("published"),
			])
			.where((eb) => eb.or([eb("questionId", "=", id), eb("questionId", "in", copies)]))
			.executeTakeFirst();
		return UsageSchema.parse(row);
	}

	/**
	 * A new custom draft of ours with the patch's fields, edited as it is written. Its source id
	 * is its own, naming its folder in R2.
	 */
	async create(patch: CuratedQuestionPatch): Promise<CuratedQuestion> {
		const draft = NewDraftSchema.parse(patch);
		const id = newQuestionId();
		const now = Date.now();
		const row = await db
			.insertInto("questions")
			.values({
				...columnsOf(draft),
				tags: JSON.stringify(draft.tags),
				id,
				source: "custom",
				sourceId: id,
				status: "draft",
				editedAt: now,
				createdAt: now,
				updatedAt: now,
			})
			.returningAll()
			.executeTakeFirst();
		return CuratedQuestionSchema.parse(row);
	}

	/**
	 * Edits one of ours and marks it edited; a published one's edit reaches recruiters at once.
	 * Null for none, or for an edit that would empty a published one's text.
	 */
	async update(id: QuestionId, patch: CuratedQuestionPatch): Promise<CuratedQuestion | null> {
		const parsed = CuratedQuestionPatchSchema.parse(patch);
		if (Object.keys(parsed).length === 0) return this.get(id);
		const now = Date.now();
		const row = await db
			.updateTable("questions")
			.set({ ...columnsOf(parsed), editedAt: now, updatedAt: now })
			.where("id", "=", id)
			.where(OURS)
			.$if(empties(parsed), (query) => query.where("status", "=", "draft"))
			.returningAll()
			.executeTakeFirst();
		return oursOrNull(row);
	}

	/**
	 * Publishes a draft of ours, or says what it lacks, in the editor's order. Null for none, or
	 * when a concurrent call published it first.
	 *   no statement or difficulty → { published: false, missing: ["statement", "difficulty"] }
	 */
	async publish(id: QuestionId): Promise<CuratedQuestionPublishResult | null> {
		const question = await this.get(id);
		if (question === null) return null;
		if (question.status === "published") return { published: true, question };

		const missing = missingOf(question);
		if (missing.length > 0) return { published: false, missing };

		// The table's CHECK refuses one an edit emptied since the read.
		const published = await this.move(id, "published");
		if (published === null) return null;
		return { published: true, question: published };
	}

	/** Takes one of ours back to a draft; jobs using it keep it. Null for no published one. */
	unpublish(id: QuestionId): Promise<CuratedQuestion | null> {
		return this.move(id, "draft");
	}

	/** Deletes a draft of ours that no job uses and no company copied. False when it can't. */
	async remove(id: QuestionId): Promise<boolean> {
		const removed = await db
			.deleteFrom("questions")
			.where("id", "=", id)
			.where(OURS)
			.where("status", "=", "draft")
			.where(({ exists, not, selectFrom }) =>
				not(exists(selectFrom("jobs").select("id").where("questionId", "=", id))),
			)
			.where(({ exists, not, selectFrom }) =>
				not(exists(selectFrom("questions as copies").select("id").where("basedOn", "=", id))),
			)
			.returning("id")
			.executeTakeFirst();
		return removed !== undefined;
	}

	/** Moves one of ours to `status` from the other; null when it is not there to move. */
	private async move(id: QuestionId, status: QuestionStatus): Promise<CuratedQuestion | null> {
		const row = await db
			.updateTable("questions")
			.set({ status, updatedAt: Date.now() })
			.where("id", "=", id)
			.where(OURS)
			.where("status", "<>", status)
			.returningAll()
			.executeTakeFirst();
		return oursOrNull(row);
	}
}
