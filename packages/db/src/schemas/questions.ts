import {
	CODE_LANGUAGES,
	OrgIdSchema,
	QuestionIdSchema,
	storage,
	UserIdSchema,
} from "@xhire/common";
import { z } from "zod";

import { isUnset } from "@/schemas/assessments";
import { json } from "@/schemas/names";

/** Where one of ours comes from: LeetCode, or a tech lead of ours. */
export const QUESTION_SOURCES = ["leetcode", "custom"] as const;

/** How hard a question is. */
export const QUESTION_DIFFICULTIES = ["easy", "medium", "hard"] as const;

/** Whether one of ours reaches recruiters: only a published one does. */
export const QUESTION_STATUSES = ["draft", "published"] as const;

/** One of QUESTION_STATUSES. */
export type QuestionStatus = (typeof QUESTION_STATUSES)[number];

/** What every question holds, ours or a company's. Its images are in R2. */
const CONTENT = {
	id: QuestionIdSchema,
	title: z.string().min(1),
	difficulty: z.enum(QUESTION_DIFFICULTIES),
	/** Its topics, e.g. `["Array", "Hash Table"]`. */
	tags: json(z.array(z.string())),
	/** Markdown, its examples and constraints included; empty only while a draft of ours is written. */
	statement: z.string(),
	/** Markdown, its code included; null when it has none. Never shown to the candidate. */
	solution: z.string().nullable(),
	createdAt: z.int(),
	updatedAt: z.int(),
};

/** What only ours hold. */
const OURS = {
	orgId: z.null(),
	createdBy: z.null(),
	basedOn: z.null(),
	source: z.enum(QUESTION_SOURCES),
	/** Its id at its source, e.g. LeetCode's slug `two-sum`; a custom one's own id. */
	sourceId: z.string().min(1),
	/** The number its source shows it under, e.g. `1` for Two Sum; null for a custom one. */
	number: z.string().min(1).nullable(),
	/** When an admin last edited it, in milliseconds; null while it is as indexed. */
	editedAt: z.int().nullable(),
};

/** One of ours, published: all recruiters need is set. */
const PublishedSchema = z.strictObject({ ...CONTENT, ...OURS, status: z.literal("published") });

/**
 * One of ours taken back to a draft, as recruiters whose job still uses it read it (see
 * visibleTo): it was published once, so it has a difficulty, but its title may be emptied since.
 */
const UnpublishedSchema = PublishedSchema.extend({ status: z.literal("draft"), title: z.string() });

/** A company's copy of one of ours (`basedOn`), which its recruiters edit. */
const CompanyRowSchema = z.strictObject({
	...CONTENT,
	orgId: OrgIdSchema,
	createdBy: UserIdSchema,
	basedOn: QuestionIdSchema,
	source: z.null(),
	sourceId: z.null(),
	number: z.null(),
	status: z.null(),
	editedAt: z.null(),
});

/** A question of either kind; each carries only its own columns, as the table's CHECK keeps them. */
export const QuestionSchema = z.union([PublishedSchema, UnpublishedSchema, CompanyRowSchema]);

/** A question, as its row holds it. */
export type Question = z.infer<typeof QuestionSchema>;

/** One of QUESTION_DIFFICULTIES. */
type Difficulty = Question["difficulty"];

/** The code a question's editor opens with, by language: `{ cpp: "class Solution {…};" }`. */
export const QuestionTemplatesSchema = z.partialRecord(z.enum(CODE_LANGUAGES), z.string());

/** See QuestionTemplatesSchema. */
export type QuestionTemplates = z.infer<typeof QuestionTemplatesSchema>;

/** A question to index: one of ours, as its source gives it, with its templates. */
export type NewQuestion = Omit<
	z.infer<typeof PublishedSchema>,
	"id" | "orgId" | "createdBy" | "basedOn" | "status" | "editedAt" | "createdAt" | "updatedAt"
> & { templates: QuestionTemplates };

/** One of our questions' files in R2, its images among them: questions/leetcode/two-sum/<file>. */
export function questionFile(
	source: (typeof QUESTION_SOURCES)[number],
	sourceId: string,
	file: string,
): string {
	return storage.questions.file(source, sourceId, file);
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

/** A question as a list shows it: one of our published ones, or a company's. */
export const QuestionSummarySchema = z.union([
	PublishedSchema.pick(SUMMARY),
	CompanyRowSchema.pick(SUMMARY),
]);

/** See QuestionSummarySchema. */
export type QuestionSummary = z.infer<typeof QuestionSummarySchema>;

/** The columns a summary reads. */
export const QUESTION_SUMMARY_COLUMNS = PublishedSchema.pick(SUMMARY).keyof().options;

/**
 * A question as its technical interview asks it, to the candidate and the agent: never its
 * solution, nor its tags, which name the approach.
 */
export const AskedQuestionSchema = PublishedSchema.pick({
	title: true,
	difficulty: true,
	statement: true,
});

/** See AskedQuestionSchema. */
export type AskedQuestion = z.infer<typeof AskedQuestionSchema>;

/**
 * A question as the technical interview's evaluation reads it, after the call: what was asked, and its
 * solution, which the candidate's are judged against. Never sent to the call.
 */
export const JudgedQuestionSchema = PublishedSchema.pick({
	title: true,
	difficulty: true,
	statement: true,
	solution: true,
});

/** See JudgedQuestionSchema. */
export type JudgedQuestion = z.infer<typeof JudgedQuestionSchema>;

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

/** The most characters in a solution; our longest, in many languages, has about 137,000. */
export const MAX_SOLUTION_LENGTH = 200_000;

/** The most topics a question has; ours have at most 15. */
export const MAX_TOPICS = 20;

/** The most characters in a topic; our longest has 41. */
export const MAX_TOPIC_LENGTH = 60;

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

/**
 * A draft of ours as our admins read it (models/questions/curated.ts): it may lack anything while
 * it is written, its difficulty included.
 */
const DraftSchema = UnpublishedSchema.extend({ difficulty: CONTENT.difficulty.nullable() });

/** One of ours as our admins read it, a draft or published. */
export const CuratedQuestionSchema = z.union([PublishedSchema, DraftSchema]);

/** See CuratedQuestionSchema. */
export type CuratedQuestion = z.infer<typeof CuratedQuestionSchema>;

/**
 * An admin's edit to one of ours: each field it sets replaces what is stored. Text may be emptied,
 * as a draft's is while written; a published one's never is (see CuratedQuestions.update). An empty
 * solution clears it; topics may be new ones, each kept once.
 *   { difficulty: "medium", tags: ["Array", "Prefix Sum"] };  { solution: "" } → no solution
 */
export const CuratedQuestionPatchSchema = z.strictObject({
	title: z.string().trim().max(MAX_QUESTION_TITLE_LENGTH).optional(),
	statement: z.string().trim().max(MAX_STATEMENT_LENGTH).optional(),
	solution: z.string().trim().max(MAX_SOLUTION_LENGTH).optional(),
	difficulty: z.enum(QUESTION_DIFFICULTIES).optional(),
	tags: z
		.array(z.string().trim().min(1).max(MAX_TOPIC_LENGTH))
		.max(MAX_TOPICS)
		.transform((tags) => [...new Set(tags)])
		.optional(),
});

/** See CuratedQuestionPatchSchema. */
export type CuratedQuestionPatch = z.input<typeof CuratedQuestionPatchSchema>;

/** What one of ours needs to be published, in the editor's order. */
export const CURATED_QUESTION_REQUIREMENTS = ["title", "statement", "difficulty"] as const;

/** One of CURATED_QUESTION_REQUIREMENTS. */
export type CuratedQuestionRequirement = (typeof CURATED_QUESTION_REQUIREMENTS)[number];

/**
 * The requirements one of ours still lacks, in the editor's order.
 *   { title: "Two Sum", statement: " ", difficulty: null, … } → ["statement", "difficulty"]
 */
export function missingOf(question: CuratedQuestion): CuratedQuestionRequirement[] {
	return CURATED_QUESTION_REQUIREMENTS.filter((requirement) => isUnset(question[requirement]));
}

/** Publishing one of ours: done, or what it lacks. */
export type CuratedQuestionPublishResult =
	| { published: true; question: CuratedQuestion }
	| { published: false; missing: CuratedQuestionRequirement[] };

/** One of ours as the admin's list shows it. */
export const CuratedQuestionSummarySchema = DraftSchema.pick({
	id: true,
	number: true,
	title: true,
	difficulty: true,
	tags: true,
}).extend({ status: z.enum(QUESTION_STATUSES) });

/** See CuratedQuestionSummarySchema. */
export type CuratedQuestionSummary = z.infer<typeof CuratedQuestionSummarySchema>;

/** The admin's list filters: a recruiter's, and the status; null for any. */
export const CuratedQuestionFiltersSchema = QuestionFiltersSchema.extend({
	status: z.enum(QUESTION_STATUSES).nullable(),
});

/** See CuratedQuestionFiltersSchema. */
export type CuratedQuestionFilters = z.infer<typeof CuratedQuestionFiltersSchema>;

/** A page of the admin's list, the total and page count, and each status's count. */
export type CuratedQuestionPage = {
	questions: CuratedQuestionSummary[];
	total: number;
	page: number;
	pages: number;
	counts: Record<QuestionStatus, number>;
};

/** Drafts using one of ours, which its edits reach, and published jobs with a copy of it. */
export type QuestionUsage = { drafts: number; published: number };
