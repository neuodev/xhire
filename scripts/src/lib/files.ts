/** Reading and writing the JSON files the scripts keep on disk, a folder per item. */

import { existsSync } from "node:fs";
import { readdir, readFile, rename, writeFile } from "node:fs/promises";
import type { z } from "zod";

/** What a file or folder is written as until it is whole. */
export const PART = ".part";

/** The JSON file, parsed with the schema. */
export async function read<T extends z.ZodType>(file: string, schema: T): Promise<z.output<T>> {
	return schema.parse(JSON.parse(await readFile(file, "utf8")));
}

/** Saves the value as JSON, through a temporary file so an interrupted run never leaves half. */
export async function save(file: string, value: unknown): Promise<void> {
	await writeFile(`${file}${PART}`, JSON.stringify(value));
	await rename(`${file}${PART}`, file);
}

/** The items in the folder by slug: its whole subfolders. */
export async function slugs(dir: string): Promise<string[]> {
	if (!existsSync(dir)) return [];
	const entries = await readdir(dir, { withFileTypes: true });
	return entries
		.filter((entry) => entry.isDirectory() && !entry.name.endsWith(PART))
		.map(({ name }) => name);
}
