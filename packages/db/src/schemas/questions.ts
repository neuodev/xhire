import { z } from "zod";

import { json } from "@/schemas/names";

/** Where a question comes from: LeetCode, or a tech lead of ours. */
const QUESTION_SOURCES = ["leetcode", "custom"] as const;

/** How hard a question is. */
const DIFFICULTIES = ["easy", "medium", "hard"] as const;

/** A question, statement included. Its solutions are SolutionSchema's rows; its images in R2. */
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
	/** Its source's own write-up in Markdown; null when it has none. */
	officialSolution: z.string().nullable(),
});

export type Question = z.infer<typeof QuestionSchema>;

/** A solution someone posted for a question. */
export const SolutionSchema = z.strictObject({
	id: z.uuid(),
	questionId: z.uuid(),
	/** Its id at its source, e.g. `3619262` on LeetCode. */
	sourceId: z.string().min(1),
	title: z.string(),
	/** Its author's username at its source, e.g. `rahulvarma5297`. */
	author: z.string(),
	upvotes: z.int().nonnegative(),
	/** Markdown, its code included. */
	content: z.string(),
});

export type Solution = z.infer<typeof SolutionSchema>;

/** A solution to index: all of it but the ids, which the index gives it. */
export type NewSolution = Omit<Solution, "id" | "questionId">;

/** A question to index with its solutions: all of it but our id, which the index gives it. */
export type NewQuestion = Omit<Question, "id"> & { solutions: NewSolution[] };
