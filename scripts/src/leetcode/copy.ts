/**
 * Our copy of LeetCode on disk, which the leetcode:* scripts build in turn: where each keeps its
 * files, their shapes, and the links a question's text holds.
 *
 *   tmp/leetcode/raw/<slug>/       scrape, premium: question.json as its source has it,
 *                                  playgrounds.json, templates.json, images.json, and the
 *                                  images, named by a hash of their URL; what backup and sync move
 *   tmp/leetcode/packaged/<slug>/  package: question.json, each text with its Markdown and its
 *                                  links pointing at the images beside it, and its templates in
 *                                  the languages we offer; what indexing reads
 */
import { existsSync } from "node:fs";
import path from "node:path";
import type { leetcode } from "@xhire/api";
import { QuestionTemplatesSchema } from "@xhire/db/schemas";
import { filter, flatMap, isNonNull, map, pipe, unique } from "remeda";
import { z } from "zod";

import { ROOT } from "@/lib/root";

/** Each question as scrape and premium save it, and as backup keeps it. */
export const FETCHED = path.join(ROOT, "tmp/leetcode/raw");

/** Each question as package leaves it, ready to index. */
export const PACKAGED = path.join(ROOT, "tmp/leetcode/packaged");

/** A question's own file, in both folders. */
export const QUESTION = "question.json";

/** The code of the playgrounds a fetched question's solutions embed, by id. */
export const PLAYGROUNDS = "playgrounds.json";

/** The code a fetched question's editor starts with, per language; empty when it has none. */
export const TEMPLATES = "templates.json";

/** The image file each link in a fetched question shows, by link; null for one not downloaded. */
export const IMAGES = "images.json";

/** Each image type we keep, by its extension. */
export const IMAGE_TYPE_BY_EXTENSION: Record<string, string> = {
	png: "image/png",
	jpg: "image/jpeg",
	gif: "image/gif",
	svg: "image/svg+xml",
	webp: "image/webp",
};

/** A playground a solution embeds, its id captured. */
export const PLAYGROUND =
	/<iframe src="https:\/\/leetcode\.com\/playground\/([A-Za-z0-9]+)\/shared"[^>]*>\s*<\/iframe>/g;

/** An image's link, in HTML (`<img src="…"`) or Markdown (`![…](…)`): what precedes it, then it. */
export const IMAGE = /(<img\b[^>]*?\bsrc="|!\[[^\]]*\]\(\s*<?)([^"\s)>]+)/gi;

/**
 * The fetched questions among these with no templates saved yet:
 *   two-sum with question.json and no templates.json → kept; one with both, or with neither → not
 */
export function withoutTemplates(slugs: string[]): string[] {
	return filter(
		slugs,
		(slug) =>
			existsSync(path.join(FETCHED, slug, QUESTION)) &&
			!existsSync(path.join(FETCHED, slug, TEMPLATES)),
	);
}

/** A community solution, as its source has it. */
const CommunitySolutionSchema = z.strictObject({
	id: z.int(),
	title: z.string(),
	author: z.string(),
	upvotes: z.int(),
	content: z.string(),
});

/** A question with its official solution and most upvoted community ones, as fetched. */
const FetchedSchema = z.strictObject({
	id: z.string(),
	slug: z.string(),
	title: z.string(),
	difficulty: z.enum(["easy", "medium", "hard"]),
	tags: z.array(z.strictObject({ name: z.string(), slug: z.string() })),
	statement: z.string(),
	officialSolution: z.string().nullable(),
	communitySolutions: z.array(CommunitySolutionSchema),
}) satisfies z.ZodType<leetcode.Question & { communitySolutions: leetcode.CommunitySolution[] }>;

/** A statement as package writes it: its HTML, and as Markdown. */
const StatementSchema = z.strictObject({ html: z.string(), md: z.string() });

/** A solution as package writes it: as fetched, and as tidied Markdown. */
const SolutionSchema = z.strictObject({ original: z.string(), md: z.string() });

/** A statement or a solution as package writes it. */
type Converted = z.output<typeof StatementSchema | typeof SolutionSchema>;

/**
 * A question as tmp/leetcode/raw's question.json holds it: as fetched, text by text, or as converted
 * there by the conversion package now runs, whose Markdown it writes anew.
 */
export const QuestionSchema = FetchedSchema.extend({
	statement: z.union([z.string(), StatementSchema]),
	officialSolution: z.union([z.string(), SolutionSchema]).nullable(),
	communitySolutions: z.array(
		CommunitySolutionSchema.extend({ content: z.union([z.string(), SolutionSchema]) }),
	),
});

/** See QuestionSchema. */
export type Question = z.output<typeof QuestionSchema>;

/**
 * A question as package writes it, and indexing reads it. Its templates are keyed by our
 * language ids, only those we offer: `{ cpp: "class Solution {…};", go: "func twoSum(…) {…}" }`.
 */
export const PackagedSchema = FetchedSchema.extend({
	statement: StatementSchema,
	officialSolution: SolutionSchema.nullable(),
	communitySolutions: z.array(CommunitySolutionSchema.extend({ content: SolutionSchema })),
	templates: QuestionTemplatesSchema,
});

/** See PackagedSchema. */
export type Packaged = z.output<typeof PackagedSchema>;

/** playgrounds.json: each playground's code per language by id, null for one deleted. */
export const PlaygroundsSchema = z.record(
	z.string(),
	z.array(z.strictObject({ language: z.string(), code: z.string() })).nullable(),
) satisfies z.ZodType<Record<string, leetcode.PlaygroundCode[] | null>>;

/** templates.json: each language's starter code, by LeetCode's name for it (`cpp`, `python3`). */
export const TemplatesSchema = z.array(
	z.strictObject({ language: z.string(), code: z.string() }),
) satisfies z.ZodType<leetcode.Template[]>;

/** images.json: each image link's file, null for one not downloaded. */
export const ImagesSchema = z.record(z.string(), z.string().nullable());

/**
 * A text as its source has it, converted or not:
 *   "<p>Given…</p>" → itself;  { html: "<p>Given…</p>", md } → its html;  { original, md } → its original
 */
export function readOriginal(text: string | Converted): string {
	if (typeof text === "string") return text;
	if ("html" in text) return text.html;
	return text.original;
}

/** The text of the question's solutions as their source has them: its official one, if any, then the community's. */
function listSolutions(question: Question): string[] {
	return pipe(
		[question.officialSolution, ...map(question.communitySolutions, (each) => each.content)],
		filter(isNonNull),
		map(readOriginal),
	);
}

/**
 * Every image link the texts hold, once each:
 *   ["![](a.png)", '<img src="a.png"> ![](b.png)'] → ["a.png", "b.png"]
 */
export function findImageLinks(texts: string[]): string[] {
	return pipe(
		texts,
		flatMap((text) => Array.from(text.matchAll(IMAGE), ([, , link]) => link)),
		unique(),
	);
}

/** Every image link the question's statement and solutions hold, once each (findImageLinks). */
export function imageLinks(question: Question): string[] {
	return findImageLinks([readOriginal(question.statement), ...listSolutions(question)]);
}

/**
 * Every playground the question's solutions embed, once each, by id:
 *   two solutions embedding playground/aB3dE9/shared → ["aB3dE9"]
 */
export function playgroundIds(question: Question): string[] {
	return pipe(
		listSolutions(question),
		flatMap((text) => Array.from(text.matchAll(PLAYGROUND), ([, id]) => id)),
		unique(),
	);
}
