/**
 * Technical questions as recruiters read them, and as a candidate's technical interview asks
 * them (ofApplication): ours, indexed from their source, and companies' copies, which their
 * recruiters edit for a job (models/questions/edits.ts). Our admins manage ours, drafts
 * included, in models/questions/curated.ts.
 */

import {
	type ApplicationId,
	ApplicationIdSchema,
	CODE_LANGUAGES,
	newQuestionId,
	type OrgId,
	type QuestionId,
	QuestionIdSchema,
} from "@xhire/common";
import {
	type Expression,
	type ExpressionBuilder,
	type SelectQueryBuilder,
	type SqlBool,
	sql,
} from "kysely";
import { z } from "zod";

import { cutPage, decodeCursor, filterAfter, type OrderKeys, sortBy } from "@/cursor";
import { batch, chunked, db, expr, hasWords, type Tables } from "@/db";
import { editDraft, type JobScope } from "@/models/drafts";
import { CuratedQuestions } from "@/models/questions/curated";
import { editBatch, type QuestionEdit } from "@/models/questions/edits";
import { CursorSchema, type Page } from "@/schemas/page";
import {
	type AskedQuestion,
	AskedQuestionSchema,
	type JudgedQuestion,
	JudgedQuestionSchema,
	type NewQuestion,
	QUESTION_SUMMARY_COLUMNS,
	QUESTIONS_PER_PAGE,
	type Question,
	type QuestionFilters,
	type QuestionPage,
	QuestionPatchSchema,
	QuestionSchema,
	type QuestionSummary,
	QuestionSummarySchema,
	type QuestionTemplates,
	QuestionTemplatesSchema,
} from "@/schemas/questions";

/**
 * Writes the question's templates, a row per language, finding the question by its source id as
 * the same batch indexes it. Each row binds 4 values, so 14 languages bind 56, one statement;
 * more languages than D1's parameters take split into more (chunked). None for a question
 * without templates; throws for a language we do not offer.
 */
function upsertTemplates(
	question: Pick<NewQuestion, "source" | "sourceId">,
	templates: QuestionTemplates,
) {
	const parsed = QuestionTemplatesSchema.parse(templates);
	const questionId = db
		.selectFrom("questions")
		.select("id")
		.where("source", "=", question.source)
		.where("sourceId", "=", question.sourceId);
	const rows = CODE_LANGUAGES.flatMap((language) => {
		const code = parsed[language];
		return code === undefined ? [] : [{ questionId, language, code }];
	});
	return chunked(rows, (chunk) =>
		db
			.insertInto("questionTemplates")
			.values(chunk)
			.onConflict((conflict) =>
				conflict
					.columns(["questionId", "language"])
					.doUpdateSet((eb) => ({ code: eb.ref("excluded.code") })),
			),
	);
}

/** Each difficulty's count, as list() reads it. */
const CountsSchema = z.strictObject({ easy: z.number(), medium: z.number(), hard: z.number() });

/** A topic, as topics() reads it. */
const TopicSchema = z.strictObject({ topic: z.string() });

/**
 * A question's place in search()'s order, as its cursor keeps it: the company's own before ours
 * (ours 0, then 1), numbered before unnumbered, then by number, title and id. An unnumbered one's
 * number is 0, as `unnumbered` already orders it.
 */
const QuestionCursorSchema = z.strictObject({
	ours: z.union([z.literal(0), z.literal(1)]),
	unnumbered: z.union([z.literal(0), z.literal(1)]),
	number: z.int(),
	title: z.string(),
	id: QuestionIdSchema,
});

/** A question's place in search()'s order, as its cursor keeps it. */
type QuestionCursor = z.infer<typeof QuestionCursorSchema>;

/**
 * search()'s order, key by key, each ascending; a later key only orders questions the keys
 * before it tie on. Each matches a field of the cursor (QuestionCursorSchema), in this order:
 *   ours        org_id IS NULL                         0 for the company's own, 1 for ours: its own first
 *   unnumbered  number IS NULL                         0 numbered, 1 not (a custom one): numbered first
 *   number      coalesce(CAST(number AS INTEGER), 0)   "10" as 10, so it comes after "9"; 0 for none
 *   title       title                                  alphabetically
 *   id          id                                     breaks ties, so every question has one place
 */
const PLACE_KEYS: OrderKeys = [
	sql`org_id IS NULL`,
	sql`number IS NULL`,
	sql`coalesce(CAST(number AS INTEGER), 0)`,
	sql`title`,
	sql`id`,
];

/**
 * The questions after a place in search()'s order (filterAfter, on PLACE_KEYS):
 *   place (1, 0, 12, "Integer to Roman", "3f…"):
 *   (1, 0, 13, "Roman to Integer", "07…")  → after: 13 > 12 decides
 *   (1, 0, 12, "Integer to Roman", "40…")  → after: only the id differs, and "40…" > "3f…"
 *   (0, 1, 0, "Our own rate limiter", "9a…") → before: 0 < 1, the company's own come first
 */
function questionsAfter(place: QuestionCursor) {
	const { ours, unnumbered, number, title, id } = place;
	return filterAfter(PLACE_KEYS, [ours, unnumbered, number, title, id]);
}

/**
 * A question's place in search()'s order, as SQLite computes it: a number reads as its leading
 * digits, as CAST does ("12" → 12).
 *   { orgId: null, number: "12", title: "Integer to Roman", id } → { ours: 1, unnumbered: 0, number: 12, … }
 */
function placeOf({ orgId, number, title, id }: QuestionSummary) {
	return {
		ours: orgId === null ? 1 : 0,
		unnumbered: number === null ? 1 : 0,
		number: number === null ? 0 : Number.parseInt(number, 10),
		title,
		id,
	};
}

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
	async get(orgId: OrgId | null, id: QuestionId): Promise<Question | null> {
		const row = await db
			.selectFrom("questions")
			.selectAll()
			.where("id", "=", id)
			.where(visibleTo(orgId))
			.executeTakeFirst();
		return row === undefined ? null : QuestionSchema.parse(row);
	}

	/**
	 * The question the application's job asks; null for no such application. A published job
	 * always has one (PUBLISH_FIELDS).
	 */
	async ofApplication(applicationId: ApplicationId): Promise<AskedQuestion | null> {
		const row = await db
			.selectFrom("applications")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.innerJoin("questions", "questions.id", "jobs.questionId")
			.select(["questions.title", "questions.difficulty", "questions.statement"])
			.where("applications.id", "=", ApplicationIdSchema.parse(applicationId))
			.executeTakeFirst();
		return row === undefined ? null : AskedQuestionSchema.parse(row);
	}

	/**
	 * The question the application's job asks, with its solution, for judging the candidate's after the
	 * call; null for no such application. Never for the call itself, which ofApplication serves.
	 */
	async readJudged(applicationId: ApplicationId): Promise<JudgedQuestion | null> {
		const row = await db
			.selectFrom("applications")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.innerJoin("questions", "questions.id", "jobs.questionId")
			.select([
				"questions.title",
				"questions.difficulty",
				"questions.statement",
				"questions.solution",
			])
			.where("applications.id", "=", ApplicationIdSchema.parse(applicationId))
			.executeTakeFirst();
		return row === undefined ? null : JudgedQuestionSchema.parse(row);
	}

	/**
	 * The code the application's question opens with, by language. A company's copy, as a published
	 * job asks, takes the templates of the one of ours it is based on.
	 */
	async templates(applicationId: ApplicationId): Promise<QuestionTemplates> {
		const rows = await db
			.selectFrom("applications")
			.innerJoin("jobs", "jobs.id", "applications.jobId")
			.innerJoin("questions", "questions.id", "jobs.questionId")
			.innerJoin("questionTemplates", (join) =>
				join.on((eb) =>
					eb(
						"questionTemplates.questionId",
						"=",
						eb.fn.coalesce("questions.basedOn", "questions.id"),
					),
				),
			)
			.select(["questionTemplates.language", "questionTemplates.code"])
			.where("applications.id", "=", ApplicationIdSchema.parse(applicationId))
			.execute();
		return QuestionTemplatesSchema.parse(
			Object.fromEntries(rows.map((row) => [row.language, row.code])),
		);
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

	/**
	 * A page of what the organization chooses from (see listedTo) under the filters, in list()'s
	 * order with the id breaking ties, up to `limit`: the first with `after` null, then each after
	 * the cursor the one before it gave (schemas/page.ts). The cursor is the last question's place
	 * in that order (QuestionCursorSchema), so the next page starts strictly after it:
	 *   last of the page: ours, number "12", "Integer to Roman", id "3f…"
	 *   → next: { ours: 1, unnumbered: 0, number: 12, title: "Integer to Roman", id: "3f…" }, the
	 *     questions whose (ours, unnumbered, number, title, id) are greater
	 */
	async search({
		orgId,
		filters,
		limit,
		after,
	}: {
		orgId: OrgId;
		filters: Omit<QuestionFilters, "page">;
		limit: number;
		after: string | null;
	}): Promise<Page<QuestionSummary>> {
		/** Where the page starts: after the place the cursor keeps; at the first question without one. */
		const from =
			after === null ? null : decodeCursor(QuestionCursorSchema, CursorSchema.parse(after));
		const rows = await db
			.selectFrom("questions")
			.select(QUESTION_SUMMARY_COLUMNS)
			.where(listedTo(orgId))
			.where(matching(filters))
			.where(ofDifficulty(filters.difficulty))
			.$call((query) => {
				if (from === null) return query;
				return query.where(questionsAfter(from));
			})
			.$call(sortBy(PLACE_KEYS))
			.limit(limit + 1)
			.execute();
		const questions = z.array(QuestionSummarySchema).parse(rows);
		return cutPage({ rows: questions, limit, readKeys: placeOf });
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
		return this.get(orgId, QuestionIdSchema.parse(row.questionId));
	}

	/**
	 * Indexes our questions, published, with their templates. One indexed before, by source and
	 * source id, is updated and keeps its id and status, so what links to it still does; one an
	 * admin edited is left as it is, but for its templates, which admins do not edit. One batch:
	 * all of it, or none. One statement per row, as D1 binds at most 100 values a statement.
	 */
	async upsert(questions: readonly NewQuestion[]): Promise<void> {
		if (questions.length === 0) return;
		const now = Date.now();
		await batch(
			questions.flatMap(({ templates, ...question }) => [
				db
					.insertInto("questions")
					.values({
						...question,
						id: newQuestionId(),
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
				...upsertTemplates(question, templates),
			]),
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
