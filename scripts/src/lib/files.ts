/** Reading and writing the JSON files the scripts keep on disk, a folder per item. */
import { existsSync } from "node:fs";
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import { filter, map, pipe } from "remeda";
import type { z } from "zod";

/** What a file or folder is written as until it is whole: two-sum.part, question.json.part. */
export const PART = ".part";

/**
 * The JSON file, parsed with the schema; throws when it is not there or not in its shape:
 *   await read("tmp/leetcode/raw/two-sum/images.json", ImagesSchema) → { "a.png": "3f9a1c2e.png" }
 */
export async function read<T extends z.ZodType>(file: string, schema: T): Promise<z.output<T>> {
	return schema.parse(JSON.parse(await readFile(file, "utf8")));
}

/**
 * Saves the value as JSON, through a temporary file so an interrupted run never leaves half:
 *   save("two-sum/images.json", {}) → writes two-sum/images.json.part, then renames it
 */
export async function save(file: string, value: unknown): Promise<void> {
	await writeFile(`${file}${PART}`, JSON.stringify(value));
	await rename(`${file}${PART}`, file);
}

/**
 * The items in the folder by slug: its subfolders, but those still being written; none when the
 * folder is not there yet:
 *   raw/ holding two-sum/, add-two-numbers.part/ and notes.txt → ["two-sum"]
 */
export async function slugs(dir: string): Promise<string[]> {
	if (!existsSync(dir)) return [];
	return pipe(
		await readdir(dir, { withFileTypes: true }),
		filter((entry) => entry.isDirectory() && !entry.name.endsWith(PART)),
		map((entry) => entry.name),
	);
}
