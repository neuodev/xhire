import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { json } from "@/schemas/names";

/** Where one of ours comes from: LeetCode, or a tech lead of ours. */
export const QUESTION_SOURCES = ["leetcode", "custom"] as const;

/** How hard a question is. */
export const QUESTION_DIFFICULTIES = ["easy", "medium", "hard"] as const;

/** What every question holds, ours or a company's. Its images are in R2. */
const CONTENT = {
	id: z.uuid(),
	title: z.string().min(1),
	difficulty: z.enum(QUESTION_DIFFICULTIES),
	/** Its topics, e.g. `["Array", "Hash Table"]`. */
	tags: json(z.array(z.string())),
	/** Markdown, its examples and constraints included. */
	statement: z.string(),
	/** Markdown, its code included; null when it has none. Never shown to the candidate. */
	solution: z.string().nullable(),
	createdAt: z.int(),
	updatedAt: z.int(),
};

/** One of ours, shared by everyone. */
const OurRowSchema = z.strictObject({
	...CONTENT,
	orgId: z.null(),
	createdBy: z.null(),
	basedOn: z.null(),
	source: z.enum(QUESTION_SOURCES),
	/** Its id at its source, e.g. LeetCode's slug `two-sum`. */
	sourceId: z.string().min(1),
	/** The number its source shows it under, e.g. `1` for Two Sum; null for a custom one. */
	number: z.string().min(1).nullable(),
});

/** A company's copy of one of ours (`basedOn`), which its recruiters edit. */
const CompanyRowSchema = z.strictObject({
	...CONTENT,
	orgId: OrgIdSchema,
	createdBy: UserIdSchema,
	basedOn: z.uuid(),
	source: z.null(),
	sourceId: z.null(),
	number: z.null(),
});

/** A question of either kind; each carries only its own columns, as the table's CHECK keeps them. */
export const QuestionSchema = z.union([OurRowSchema, CompanyRowSchema]);

/** A question, as its row holds it. */
export type Question = z.infer<typeof QuestionSchema>;

/** One of QUESTION_DIFFICULTIES. */
type Difficulty = Question["difficulty"];

/** A question to index: one of ours, without what indexing gives it. */
export type NewQuestion = Omit<
	z.infer<typeof OurRowSchema>,
	"id" | "orgId" | "createdBy" | "basedOn" | "createdAt" | "updatedAt"
>;

/** One of our questions' files in R2, its images among them: questions/leetcode/two-sum/<file>. */
export function questionFile(
	source: (typeof QUESTION_SOURCES)[number],
	sourceId: string,
	file: string,
): string {
	return `questions/${source}/${sourceId}/${file}`;
}

/** How many questions a page of a list holds. */
export const QUESTIONS_PER_PAGE = 50;

/** What a list shows of each question. */
const SUMMARY = {
	id: true,
	orgId: true,
	number: true,
	title: true,
	difficulty: true,
	tags: true,
} as const;

/** A question as a list shows it. */
export const QuestionSummarySchema = z.union([
	OurRowSchema.pick(SUMMARY),
	CompanyRowSchema.pick(SUMMARY),
]);

/** See QuestionSummarySchema. */
export type QuestionSummary = z.infer<typeof QuestionSummarySchema>;

/** The columns a summary reads. */
export const QUESTION_SUMMARY_COLUMNS = OurRowSchema.pick(SUMMARY).keyof().options;

/** A list's filters, null for any, and its page from 1. */
export const QuestionFiltersSchema = z.strictObject({
	query: z.string(),
	difficulty: z.enum(QUESTION_DIFFICULTIES).nullable(),
	topic: z.string().nullable(),
	page: z.int().min(1),
});

/** See QuestionFiltersSchema. */
export type QuestionFilters = z.infer<typeof QuestionFiltersSchema>;

/** A page of a list, the total and page count, and each difficulty's count. */
export type QuestionPage = {
	questions: QuestionSummary[];
	total: number;
	page: number;
	pages: number;
	counts: Record<Difficulty, number>;
};

/** The most characters in a question's title; our longest has 79. */
export const MAX_QUESTION_TITLE_LENGTH = 120;

/** The most characters in a statement; our longest has about 25,000 as HTML. */
export const MAX_STATEMENT_LENGTH = 30_000;

/**
 * A recruiter's edit to a question: each field it sets replaces what is stored, and those it
 * leaves out are kept. The solution is ours to edit, never a recruiter's.
 *
 *   { title: "Two Sum, sorted", statement: "Given a **sorted** array…" }
 */
export const QuestionPatchSchema = z.strictObject({
	title: z.string().trim().min(1).max(MAX_QUESTION_TITLE_LENGTH).optional(),
	statement: z.string().trim().min(1).max(MAX_STATEMENT_LENGTH).optional(),
});

/** See QuestionPatchSchema. */
export type QuestionPatch = z.infer<typeof QuestionPatchSchema>;
