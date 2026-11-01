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

/** The fetched questions among these with no templates saved yet. */
export function withoutTemplates(slugs: string[]): string[] {
	return slugs.filter(
		(slug) =>
			existsSync(path.join(FETCHED, slug, QUESTION)) &&
			!existsSync(path.join(FETCHED, slug, TEMPLATES)),
	);
}

/** The image file each link in a fetched question shows, by link; null for one not downloaded. */
export const IMAGES = "images.json";

/** The image types we keep, by extension. */
export const IMAGE_TYPES: Record<string, string> = {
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
export const ConvertedSchema = FetchedSchema.extend({
	statement: StatementSchema,
	officialSolution: SolutionSchema.nullable(),
	communitySolutions: z.array(CommunitySolutionSchema.extend({ content: SolutionSchema })),
	templates: QuestionTemplatesSchema,
});

/** See ConvertedSchema. */
export type Converted = z.output<typeof ConvertedSchema>;

/** A text as its source has it, converted or not. */
export function original(text: string | z.output<typeof StatementSchema | typeof SolutionSchema>) {
	if (typeof text === "string") return text;
	return "html" in text ? text.html : text.original;
}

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

/** The text of the question's solutions: its official one, if any, then the community's. */
function solutions(question: Question): string[] {
	return [question.officialSolution, ...question.communitySolutions.map(({ content }) => content)]
		.filter((text) => text !== null)
		.map(original);
}

/** Every image link the question's statement and solutions hold, once each. */
export function imageLinks(question: Question): string[] {
	const texts = [original(question.statement), ...solutions(question)];
	return [...new Set(texts.flatMap((text) => [...text.matchAll(IMAGE)].map(([, , link]) => link)))];
}

/** Every playground the question's solutions embed, once each. */
export function playgroundIds(question: Question): string[] {
	const texts = solutions(question);
	return [...new Set(texts.flatMap((text) => [...text.matchAll(PLAYGROUND)].map(([, id]) => id)))];
}
