/**
 * Where the assessments sit in a bucket, under assessments/curated/<slug>/, and the helpers backup
 * and sync move them with.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { CURATED_FOLDER } from "@xhire/db/node";

import { ASSESSMENT, LIBRARY, readAssessment } from "@/assessments/copy";
import type { Bucket } from "@/lib/buckets";
import { slugs } from "@/lib/files";

/** Where the assessments are in a bucket. */
export const PREFIX = CURATED_FOLDER;

/** Each file's content type, by extension; a data file of any other type is stored as bytes. */
const CONTENT_TYPES: Record<string, string> = { json: "application/json" };

/** The assessment a key is in: assessments/curated/recommender/data/sales.csv → recommender. */
export function slugOf(key: string): string {
	return path.relative(PREFIX, key).replace(/\/.*/, "");
}

/**
 * Every file the library lists, relative to LIBRARY: each assessment.json and its data files, e.g.
 * recommender/assessment.json and recommender/data/sales.csv.
 */
export async function libraryFiles(): Promise<string[]> {
	const files = await Promise.all(
		(await slugs(LIBRARY)).map(async (slug) => {
			const { dataFiles } = await readAssessment(slug);
			return [ASSESSMENT, ...dataFiles].map((file) => path.join(slug, file));
		}),
	);
	return files.flat();
}

/** The files on disk; each missing one is skipped with a warning. */
export function onDisk(files: string[]): string[] {
	const missing = new Set(files.filter((file) => !existsSync(path.join(LIBRARY, file))));
	for (const file of missing) console.warn(`skipped ${file}: not in tmp/assessments`);
	return files.filter((file) => !missing.has(file));
}

/** Uploads the file to the bucket, replacing its copy there. */
export async function upload({ name, client }: Bucket, file: string) {
	const command = new PutObjectCommand({
		Bucket: name,
		Key: `${PREFIX}/${file}`,
		Body: await readFile(path.join(LIBRARY, file)),
		ContentType: CONTENT_TYPES[path.extname(file).slice(1)],
	});
	await client.send(command);
}
