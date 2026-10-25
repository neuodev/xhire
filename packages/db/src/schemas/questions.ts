import { z } from "zod";

import { json } from "@/schemas/names";

/** Where a question comes from: LeetCode, or a tech lead of ours. */
const QUESTION_SOURCES = ["leetcode", "custom"] as const;

/** How hard a question is. */
const DIFFICULTIES = ["easy", "medium", "hard"] as const;

/** A question, statement and solution included. Its images are in R2. */
export const QuestionSchema = z.strictObject({
	id: z.uuid(),
	source: z.enum(QUESTION_SOURCES),
	/** Its id at its source, e.g. LeetCode's slug `two-sum`. */
	sourceId: z.string().min(1),
	/** The number its source shows it under, e.g. `1` for Two Sum; null for a custom one. */
	number: z.string().min(1).nullable(),
	title: z.string().min(1),
	difficulty: z.enum(DIFFICULTIES),
	/** Its topics, e.g. `["Array", "Hash Table"]`. */
	tags: json(z.array(z.string())),
	/** HTML, its examples and constraints included. */
	statement: z.string(),
	/** Markdown, its code included; null when it has none. */
	solution: z.string().nullable(),
});

/** A question, as its row holds it. */
export type Question = z.infer<typeof QuestionSchema>;

/** One of DIFFICULTIES. */
type Difficulty = Question["difficulty"];

/** A question to index: all of it but our id, which the index gives it. */
export type NewQuestion = Omit<Question, "id">;

/** How many questions a page of the admin's list holds. */
export const QUESTIONS_PER_PAGE = 50;

/** A question as the admin's list shows it. */
export const QuestionSummarySchema = QuestionSchema.pick({
	id: true,
	number: true,
	title: true,
	difficulty: true,
	tags: true,
});

/** See QuestionSummarySchema. */
export type QuestionSummary = z.infer<typeof QuestionSummarySchema>;

/** The admin's list filters, null for any, and its page from 1. */
export type QuestionFilters = {
	query: string;
	difficulty: Difficulty | null;
	topic: string | null;
	page: number;
};

/** A page of the admin's list, the total and page count, and each difficulty's count. */
export type QuestionPage = {
	questions: QuestionSummary[];
	total: number;
	page: number;
	pages: number;
	counts: Record<Difficulty, number>;
};
