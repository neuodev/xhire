/**
 * Where the assessments sit in a bucket, assessments/curated/<slug>/assessment.json and all of
 * them in assessments/curated.tar.gz, and the helpers backup moves them with.
 */
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { storage } from "@xhire/common";
import { forEach, map, partition } from "remeda";

import { ASSESSMENT, LIBRARY } from "@/assessments/copy";
import type { Bucket } from "@/lib/buckets";
import { slugs } from "@/lib/files";

/** Where the assessments are in a bucket, one folder each by slug: assessments/curated. */
export const PREFIX = storage.assessments.curated;

/** All of them in one archive beside that folder, for sync (lib/archive.ts). */
export const ARCHIVE = storage.assessments.archive;

/** What an assessment.json is served as. */
const CONTENT_TYPE = "application/json";

/**
 * Every assessment.json in the library, relative to LIBRARY, whether there or not:
 *   tmp/assessments holding recommender/ → ["recommender/assessment.json"]
 */
export async function listAssessments(): Promise<string[]> {
	return map(await slugs(LIBRARY), (slug) => path.join(slug, ASSESSMENT));
}

/**
 * The files on disk; each missing one is skipped with a warning:
 *   ["recommender/assessment.json", "empty/assessment.json"], empty/ holding none
 *   → ["recommender/assessment.json"], and "skipped empty/assessment.json: not in tmp/assessments"
 */
export function keepOnDisk(files: string[]): string[] {
	const [present, missing] = partition(files, (file) => existsSync(path.join(LIBRARY, file)));
	forEach(missing, (file) => console.warn(`skipped ${file}: not in tmp/assessments`));
	return present;
}

/**
 * Uploads the assessment.json to the bucket, replacing its copy there:
 *   recommender/assessment.json → assessments/curated/recommender/assessment.json
 */
export async function uploadAssessment(bucket: Bucket, file: string): Promise<void> {
	const command = new PutObjectCommand({
		Bucket: bucket.name,
		Key: `${PREFIX}/${file}`,
		Body: await readFile(path.join(LIBRARY, file)),
		ContentType: CONTENT_TYPE,
	});
	await bucket.client.send(command);
}
