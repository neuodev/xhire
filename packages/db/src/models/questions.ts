/**
 * Technical questions as recruiters read them: ours, indexed from their source, and companies'
 * copies, which their recruiters edit for a job (models/questions/edits.ts). Our admins manage
 * ours, drafts included, in models/questions/curated.ts.
 */

import type { OrgId } from "@xhire/common";
import {
	type Expression,
	type ExpressionBuilder,
	type SelectQueryBuilder,
	type SqlBool,
	sql,
} from "kysely";
import { z } from "zod";

import { batch, db, expr, hasWords, type Tables } from "@/db";
import { editDraft, type JobScope } from "@/models/drafts";
import { CuratedQuestions } from "@/models/questions/curated";
import { editBatch, type QuestionEdit } from "@/models/questions/edits";
import {
	type NewQuestion,
	QUESTION_SUMMARY_COLUMNS,
	QUESTIONS_PER_PAGE,
	type Question,
	type QuestionFilters,
	type QuestionPage,
	QuestionPatchSchema,
	QuestionSchema,
	QuestionSummarySchema,
} from "@/schemas/questions";

/** Each difficulty's count, as list() reads it. */
const CountsSchema = z.strictObject({ easy: z.number(), medium: z.number(), hard: z.number() });

/** A topic, as topics() reads it. */
const TopicSchema = z.strictObject({ topic: z.string() });

/** Ours that reach recruiters: the published ones. */
const PUBLISHED = expr.and([
	expr("questions.orgId", "is", null),
	expr("questions.status", "=", "published"),
]);

/**
 * What an organization chooses from for a job: our published questions and its own copies. Ours
 * alone for null, as any organization sees them.
 */
export function listedTo(orgId: OrgId | null): Expression<SqlBool> {
	if (orgId === null) return PUBLISHED;
	return expr.or([PUBLISHED, expr("questions.orgId", "=", orgId)]);
}

/**
 * What an organization reads: what it chooses from, and one of ours taken back to a draft that
 * one of its jobs still uses, so the job keeps it.
 */
export function visibleTo(orgId: OrgId | null): Expression<SqlBool> {
	if (orgId === null) return PUBLISHED;
	return expr.or([
		listedTo(orgId),
		expr.exists(
			expr
				.selectFrom("jobs")
				.select("jobs.id")
				.whereRef("jobs.questionId", "=", "questions.id")
				.where("jobs.orgId", "=", orgId),
		),
	]);
}

/**
 * Questions matching every word of the query in the number or title, and the topic. Our admins'
 * list narrows by them too (models/questions/curated.ts).
 *   "two sum" → "Two Sum";  "1" → number 1, among others
 */
export function matching({ query, topic }: Pick<QuestionFilters, "query" | "topic">) {
	const text = sql<string>`lower(coalesce(number, '') || ' ' || title)`;
	const tagged = sql<SqlBool>`exists (select 1 from json_each(questions.tags) where json_each.value = ${topic})`;
	return expr.and([hasWords(text, query), ...(topic === null ? [] : [tagged])]);
}

/** The questions of this difficulty; every question for null. */
export function ofDifficulty(difficulty: QuestionFilters["difficulty"]): Expression<SqlBool> {
	if (difficulty === null) return expr.lit(true);
	return expr("questions.difficulty", "=", difficulty);
}

/**
 * How many pages `total` matches fill, at least one, and the page shown: the one asked for, or the
 * last when it asks past it.
 *   1,000 matches → ⌈1,000 / 50⌉ = 20 pages;  page 25 → page 20;  0 matches → page 1 of 1
 */
export function pageOf(total: number, wanted: number): { page: number; pages: number } {
	const pages = Math.max(1, Math.ceil(total / QUESTIONS_PER_PAGE));
	return { page: Math.min(wanted, pages), pages };
}

/**
 * The query's page of questions, by number, those without one last, then by title; after any
 * order the query already has. Page 2 of 50 each skips the first 50.
 */
export function onPage<Row>(query: SelectQueryBuilder<Tables, "questions", Row>, page: number) {
	return query
		.orderBy(sql`number IS NULL`)
		.orderBy(sql`CAST(number AS INTEGER)`)
		.orderBy("title")
		.limit(QUESTIONS_PER_PAGE)
		.offset((page - 1) * QUESTIONS_PER_PAGE);
}

/** Every topic of the questions in scope, once, alphabetically: ["Array", "Backtracking"]. */
export async function topicsOf(scope: Expression<SqlBool>): Promise<string[]> {
	const { rows } = await sql<unknown>`
		SELECT DISTINCT json_each.value AS topic FROM questions, json_each(questions.tags)
		WHERE ${scope}
		ORDER BY topic
	`.execute(db);
	return z
		.array(TopicSchema)
		.parse(rows)
		.map(({ topic }) => topic);
}

export class Questions {
	/** Our questions, as our admins manage them. */
	readonly curated = new CuratedQuestions();

	/** A question the organization can read (see visibleTo), whole; null otherwise. */
	async get(orgId: OrgId | null, id: string): Promise<Question | null> {
		const row = await db
			.selectFrom("questions")
			.selectAll()
			.where("id", "=", id)
			.where(visibleTo(orgId))
			.executeTakeFirst();
		return row === undefined ? null : QuestionSchema.parse(row);
	}

	/**
	 * A page of the matches the organization chooses from (see listedTo): its own first, then ours
	 * by number, custom ones last; and each difficulty's count.
	 */
	async list(orgId: OrgId | null, filters: QuestionFilters): Promise<QuestionPage> {
		const scope = expr.and([listedTo(orgId), matching(filters)]);
		/** Each difficulty's matches under the other filters, so they stay put when one is picked. */
		const counts = CountsSchema.parse(
			await db
				.selectFrom("questions")
				.select([
					sql<number>`coalesce(sum(difficulty = 'easy'), 0)`.as("easy"),
					sql<number>`coalesce(sum(difficulty = 'medium'), 0)`.as("medium"),
					sql<number>`coalesce(sum(difficulty = 'hard'), 0)`.as("hard"),
				])
				.where(scope)
				.executeTakeFirst(),
		);
		const { difficulty } = filters;
		const all = counts.easy + counts.medium + counts.hard;
		const total = difficulty === null ? all : counts[difficulty];
		const { page, pages } = pageOf(total, filters.page);

		const rows = await onPage(
			db
				.selectFrom("questions")
				.select(QUESTION_SUMMARY_COLUMNS)
				.where(scope)
				.where(ofDifficulty(difficulty))
				.orderBy(sql`org_id IS NULL`),
			page,
		).execute();
		return { questions: z.array(QuestionSummarySchema).parse(rows), total, page, pages, counts };
	}

	/** Every topic of our published questions (see topicsOf). A copy keeps its original's. */
	topics(): Promise<string[]> {
		return topicsOf(PUBLISHED);
	}

	/**
	 * Edits the question of the organization's draft, as models/questions/edits.ts describes, and
	 * returns it as it then stands. When the draft or its question changed between the read and
	 * the write, the edit runs again against what it then finds. Null when the organization has no
	 * draft with this id using a question, or the draft kept changing.
	 */
	async edit(edit: QuestionEdit): Promise<Question | null> {
		const patch = QuestionPatchSchema.parse(edit.patch);
		return editDraft({
			empty: Object.keys(patch).length === 0,
			source: () => this.ofDraft(edit),
			batchOver: (source) => editBatch({ edit, patch, source }),
			get: (id) => this.get(edit.orgId, id),
		});
	}

	/**
	 * Points the draft back at the one of ours its company's copy was made from; the copy stays the
	 * company's. Null when the organization has no draft with this id using one of its copies, or
	 * that one of ours is no longer published, as a job may be given only what it can choose.
	 */
	async restore({ orgId, jobId }: JobScope): Promise<Question | null> {
		/** The one of ours the draft's question was copied from, while it is published. */
		const basedOn = (eb: ExpressionBuilder<Tables, "jobs">) =>
			eb
				.selectFrom("questions as copy")
				.innerJoin("questions as original", "original.id", "copy.basedOn")
				.select("copy.basedOn")
				.whereRef("copy.id", "=", "jobs.questionId")
				.where("copy.orgId", "=", orgId)
				.where("original.status", "=", "published");
		const row = await db
			.updateTable("jobs")
			.set((eb) => ({ questionId: basedOn(eb), updatedAt: Date.now() }))
			.where("id", "=", jobId)
			.where("orgId", "=", orgId)
			.where("status", "=", "draft")
			.where((eb) => eb(basedOn(eb), "is not", null))
			.returning("questionId")
			.executeTakeFirst();
		if (row === undefined || row.questionId === null) return null;
		return this.get(orgId, row.questionId);
	}

	/**
	 * Indexes our questions, published. One indexed before, by source and source id, is updated and
	 * keeps its id and status, so what links to it still does; one an admin edited is left as it
	 * is. One batch: all of it, or none. One statement per row, as D1 binds at most 100 values a
	 * statement.
	 */
	async upsert(questions: readonly NewQuestion[]): Promise<void> {
		if (questions.length === 0) return;
		const now = Date.now();
		await batch(
			questions.map((question) =>
				db
					.insertInto("questions")
					.values({
						...question,
						id: crypto.randomUUID(),
						status: "published",
						tags: JSON.stringify(question.tags),
						createdAt: now,
						updatedAt: now,
					})
					.onConflict((conflict) =>
						conflict
							.columns(["source", "sourceId"])
							.doUpdateSet((eb) => ({
								number: eb.ref("excluded.number"),
								title: eb.ref("excluded.title"),
								difficulty: eb.ref("excluded.difficulty"),
								tags: eb.ref("excluded.tags"),
								statement: eb.ref("excluded.statement"),
								solution: eb.ref("excluded.solution"),
								updatedAt: eb.ref("excluded.updatedAt"),
							}))
							.where("questions.editedAt", "is", null),
					),
			),
		);
	}

	/** The question the organization's draft uses; null for no draft or no question. */
	private async ofDraft({ orgId, jobId }: JobScope): Promise<Question | null> {
		const row = await db
			.selectFrom("jobs")
			.innerJoin("questions", "questions.id", "jobs.questionId")
			.selectAll("questions")
			.where("jobs.id", "=", jobId)
			.where("jobs.orgId", "=", orgId)
			.where("jobs.status", "=", "draft")
			.executeTakeFirst();
		return row === undefined ? null : QuestionSchema.parse(row);
	}
}
