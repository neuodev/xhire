/**
 * Where the questions sit in a bucket, as scraped, under questions/leetcode/<slug>/ and all of them
 * in questions/leetcode.tar.gz, and the helpers backup moves them with. The images there are the
 * ones the app shows, read from R2 by their file name; packaging names them the same.
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { storage } from "@xhire/common";
import { filter, flat, map, pipe } from "remeda";

import { FETCHED, IMAGE_TYPE_BY_EXTENSION } from "@/leetcode/copy";
import type { Bucket } from "@/lib/buckets";
import { PART, slugs } from "@/lib/files";

/** Where the questions are in a bucket, a folder per provider: questions/leetcode. */
export const PREFIX = storage.questions.leetcode;

/** All of them in one archive beside that folder, for sync (lib/archive.ts). */
export const ARCHIVE = storage.questions.archive;

/** Each file's content type, by its extension: the JSON files, and the images we keep. */
const CONTENT_TYPE_BY_EXTENSION: Record<string, string> = {
	json: "application/json",
	...IMAGE_TYPE_BY_EXTENSION,
};

/**
 * A question's files, relative to FETCHED, skipping unfinished writes (.part):
 *   two-sum → ["two-sum/question.json", "two-sum/images.json", "two-sum/e16f2192.png", …]
 */
async function listQuestionFiles(slug: string): Promise<string[]> {
	return pipe(
		await readdir(path.join(FETCHED, slug)),
		filter((name) => !name.endsWith(PART)),
		map((name) => path.join(slug, name)),
	);
}

/**
 * Every scraped file, relative to FETCHED, skipping unfinished writes (.part):
 *   two-sum/question.json, two-sum/playgrounds.json, two-sum/images.json, two-sum/e16f2192.png
 */
export async function listFetched(): Promise<string[]> {
	return flat(await Promise.all(map(await slugs(FETCHED), listQuestionFiles)));
}

/**
 * Uploads the scraped file to the bucket, replacing its copy there; throws for an unknown type:
 *   two-sum/e16f2192.png → questions/leetcode/two-sum/e16f2192.png, as image/png
 */
export async function uploadFetched(bucket: Bucket, file: string): Promise<void> {
	const contentType = CONTENT_TYPE_BY_EXTENSION[path.extname(file).slice(1)];
	if (contentType === undefined) throw new Error(`${file} has no known content type`);
	const command = new PutObjectCommand({
		Bucket: bucket.name,
		Key: `${PREFIX}/${file}`,
		Body: await readFile(path.join(FETCHED, file)),
		ContentType: contentType,
	});
	await bucket.client.send(command);
}
