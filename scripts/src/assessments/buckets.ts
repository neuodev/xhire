/**
 * Where the assessments sit in a bucket, assessments/curated/<slug>/assessment.json and all of
 * them in assessments/curated.tar.gz, and the helpers backup moves them with.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { storage } from "@xhire/common";

import { ASSESSMENT, LIBRARY } from "@/assessments/copy";
import type { Bucket } from "@/lib/buckets";
import { slugs } from "@/lib/files";

/** Where the assessments are in a bucket, one folder each by slug. */
export const PREFIX = storage.assessments.curated;

/** All of them in one archive beside that folder, for sync (lib/archive.ts). */
export const ARCHIVE = storage.assessments.archive;

/** Every assessment.json in the library, relative to LIBRARY: recommender/assessment.json. */
export async function libraryFiles(): Promise<string[]> {
	return (await slugs(LIBRARY)).map((slug) => path.join(slug, ASSESSMENT));
}

/** The files on disk; each missing one is skipped with a warning. */
export function onDisk(files: string[]): string[] {
	const missing = new Set(files.filter((file) => !existsSync(path.join(LIBRARY, file))));
	for (const file of missing) console.warn(`skipped ${file}: not in tmp/assessments`);
	return files.filter((file) => !missing.has(file));
}

/** Uploads the assessment.json to the bucket, replacing its copy there. */
export async function upload({ name, client }: Bucket, file: string) {
	const command = new PutObjectCommand({
		Bucket: name,
		Key: `${PREFIX}/${file}`,
		Body: await readFile(path.join(LIBRARY, file)),
		ContentType: "application/json",
	});
	await client.send(command);
}
