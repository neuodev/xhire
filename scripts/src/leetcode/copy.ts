/**
 * Our copy of LeetCode on disk, which the leetcode:* scripts build in turn: where each keeps its
 * files, their shapes, and the links a question's text holds.
 *
 *   tmp/leetcode/<slug>/   scrape, premium: question.json as its source has it, playgrounds.json,
 *                          images.json, and the images, named by a hash of their URL
 *   tmp/questions/<slug>/  package: question.json, its links pointing at the images beside it
 */

import { existsSync } from "node:fs";
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { leetcode } from "@xhire/api";
import { z } from "zod";

/** The repository's root, from scripts/dist/leetcode. */
export const ROOT = path.resolve(import.meta.dirname, "../../..");

/** Each question as fetch saves it. */
export const FETCHED = path.join(ROOT, "tmp/leetcode");

/** Each question as package leaves it, ready to upload and index. */
export const PACKAGED = path.join(ROOT, "tmp/questions");

/** A question's own file, in both folders. */
export const QUESTION = "question.json";

/** The code of the playgrounds a fetched question's solutions embed, by id. */
export const PLAYGROUNDS = "playgrounds.json";

/** The image file each link in a fetched question shows, by link; null for one not downloaded. */
export const IMAGES = "images.json";

/** What a file or folder is written as until it is whole. */
export const PART = ".part";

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

/** A question with its official solution and most upvoted community ones. */
export const QuestionSchema = z.strictObject({
	id: z.string(),
	slug: z.string(),
	title: z.string(),
	difficulty: z.enum(["easy", "medium", "hard"]),
	tags: z.array(z.strictObject({ name: z.string(), slug: z.string() })),
	statement: z.string(),
	officialSolution: z.string().nullable(),
	communitySolutions: z.array(
		z.strictObject({
			id: z.int(),
			title: z.string(),
			author: z.string(),
			upvotes: z.int(),
			content: z.string(),
		}),
	),
}) satisfies z.ZodType<leetcode.Question & { communitySolutions: leetcode.CommunitySolution[] }>;

/** A question as question.json holds it. */
export type Question = z.output<typeof QuestionSchema>;

/** playgrounds.json: each playground's code per language by id, null for one deleted. */
export const PlaygroundsSchema = z.record(
	z.string(),
	z.array(z.strictObject({ language: z.string(), code: z.string() })).nullable(),
) satisfies z.ZodType<Record<string, leetcode.PlaygroundCode[] | null>>;

/** images.json: each image link's file, null for one not downloaded. */
export const ImagesSchema = z.record(z.string(), z.string().nullable());

/** The text of the question's solutions: its official one, if any, then the community's. */
function solutions(question: Question): string[] {
	return [
		question.officialSolution,
		...question.communitySolutions.map(({ content }) => content),
	].filter((text) => text !== null);
}

/** Every image link the question's statement and solutions hold, once each. */
export function imageLinks(question: Question): string[] {
	const texts = [question.statement, ...solutions(question)];
	return [...new Set(texts.flatMap((text) => [...text.matchAll(IMAGE)].map(([, , link]) => link)))];
}

/** Every playground the question's solutions embed, once each. */
export function playgroundIds(question: Question): string[] {
	const texts = solutions(question);
	return [...new Set(texts.flatMap((text) => [...text.matchAll(PLAYGROUND)].map(([, id]) => id)))];
}

/** The JSON file, parsed with the schema. */
export async function read<T extends z.ZodType>(file: string, schema: T): Promise<z.output<T>> {
	return schema.parse(JSON.parse(await readFile(file, "utf8")));
}

/** Saves the value as JSON, through a temporary file so an interrupted run never leaves half. */
export async function save(file: string, value: unknown): Promise<void> {
	await writeFile(`${file}${PART}`, JSON.stringify(value));
	await rename(`${file}${PART}`, file);
}

/** The questions in the folder by slug: its whole subfolders. */
export async function slugs(dir: string): Promise<string[]> {
	if (!existsSync(dir)) return [];
	const entries = await readdir(dir, { withFileTypes: true });
	return entries
		.filter((entry) => entry.isDirectory() && !entry.name.endsWith(PART))
		.map(({ name }) => name);
}
