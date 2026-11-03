/**
 * The assessments that fit a job best, ranked by the database: by the words its role and skills
 * share with each assessment's title, focus, category and tags. A "Senior backend engineer"
 * asking for Go and PostgreSQL looks for "senior", "backend", "go" and "postgresql", and fits a
 * hard assessment best. Assessments.suggested() pages through them.
 */

import { AssessmentIdSchema } from "@xhire/common";
import { type RawBuilder, sql } from "kysely";
import { z } from "zod";

import type { AssessmentSummary } from "@/schemas/assessments";
import type { Job, JobDetails } from "@/schemas/jobs";

/** How many suggestions the Assessment step shows, the best first. */
export const SUGGESTIONS = 3;

/** Words so common in roles and assessments that they would match almost every one. */
const GENERIC = new Set([
	"and",
	"developer",
	"engineer",
	"for",
	"in",
	"of",
	"software",
	"the",
	"to",
	"with",
]);

/** The difficulty that fits each seniority. */
const DIFFICULTY: Record<
	NonNullable<Job["seniority"]>,
	NonNullable<AssessmentSummary["difficulty"]>
> = {
	intern: "easy",
	junior: "easy",
	mid: "medium",
	senior: "hard",
	lead: "hard",
	principal: "hard",
};

/** What a job is matched by. */
export type JobTerms = Pick<JobDetails, "role" | "seniority" | "skills">;

/**
 * The words a job is matched by: the distinct Latin words and numbers of its role and its skills'
 * English names, in lower case, less the generic ones.
 *   "Senior Full-stack engineer", skills ["React"] → senior, full, stack, react
 */
export function wantedWords(job: JobTerms): string[] {
	const all = [job.role, ...job.skills.map((skill) => skill.name.en)]
		.filter((text) => text !== null)
		.flatMap((text) => text.toLowerCase().split(/[^a-z0-9]+/));
	return [...new Set(all.filter((word) => word !== "" && !GENERIC.has(word)))];
}

/**
 * The punctuation our titles, focuses, categories and tags hold (tags are JSON text, hence the
 * quotes, brackets and commas), which ends a word as a space does.
 */
const PUNCTUATION = ["-", '"', "[", "]", ",", "(", ")", ".", "/", ":", "&", "+", "#", "'", "_"];

/**
 * The text an assessment is matched in: its title, focus, category and tags in lower case, its
 * punctuation turned into spaces, with a space at each end, so a whole word is " word " in it.
 * The marks are written into the SQL (sql.lit), not bound: a ranked query repeats this text in
 * its select, filter and order, and D1 binds at most 100 values a statement.
 *   "Go worker pool", …, ["rest-api"] → ' go worker pool … rest api '
 */
const WORDS: RawBuilder<string> = PUNCTUATION.reduce(
	(text, mark) => sql<string>`replace(${text}, ${sql.lit(mark)}, ' ')`,
	sql<string>`' ' || lower(title || ' ' || focus || ' ' || coalesce(category, '') || ' ' || tags) || ' '`,
);

/**
 * How an assessment ranks for a job, as SQL, each the higher the better:
 *   own      1 for the company's own, 0 for ours: its own come first
 *   matches  how many of the job's words it holds, whole: "go" matches "Go worker pool", not "Gopher"
 *   fits     1 when its difficulty fits the job's seniority (DIFFICULTY), else 0
 *   worth    a curated one's quality, 1 to 5; 0 for a custom one, which `own` already sets apart
 * One holding none of the job's words is never suggested (matches > 0), so a job with no role or
 * skills yet gets none. A word is written into the SQL (sql.lit) as WORDS's marks are: it is only
 * Latin letters and digits (wantedWords), so it can't break out of its quotes.
 *   job "Go developer", skills ["Redis"] → matches = (' go … ' LIKE '% go %') + (… LIKE '% redis %')
 */
export function rankOf(job: JobTerms) {
	const difficulty = job.seniority === null ? null : DIFFICULTY[job.seniority];
	return {
		own: sql<number>`(kind = 'custom')`,
		matches: sql.join(
			wantedWords(job).map((word) => sql<number>`(${WORDS} LIKE ${sql.lit(`% ${word} %`)})`),
			sql` + `,
		),
		fits: sql<number>`coalesce(difficulty = ${sql.lit(difficulty)}, 0)`,
		worth: sql<number>`coalesce(quality, 0)`,
	};
}

/**
 * Where a page of suggestions ends, as its cursor keeps it: the last one's rank (rankOf) and its
 * place among equals, newest first, then by id.
 */
export const SuggestionCursorSchema = z.strictObject({
	own: z.int(),
	matches: z.int(),
	fits: z.int(),
	worth: z.int(),
	createdAt: z.int(),
	id: AssessmentIdSchema,
});

/** See SuggestionCursorSchema. */
export type SuggestionCursor = z.infer<typeof SuggestionCursorSchema>;
