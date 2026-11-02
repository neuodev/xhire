/**
 * Where the questions sit in a bucket, as scraped, under questions/leetcode/<slug>/ and all of
 * them in questions/leetcode.tar.gz, and the helpers backup moves them with. The images there are the ones the app shows, read
 * from R2 by their file name; packaging names them the same.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { storage } from "@xhire/common";

import { FETCHED, IMAGE_TYPES } from "@/leetcode/copy";
import type { Bucket } from "@/lib/buckets";
import { PART, slugs } from "@/lib/files";

/** Where the questions are in a bucket, a folder per provider. */
export const PREFIX = storage.questions.leetcode;

/** All of them in one archive beside that folder, for sync (lib/archive.ts). */
export const ARCHIVE = storage.questions.archive;

/** Each file's content type, by extension. */
const CONTENT_TYPES: Record<string, string> = { json: "application/json", ...IMAGE_TYPES };

/**
 * Every scraped file, relative to FETCHED, skipping unfinished writes (.part):
 *   two-sum/question.json, two-sum/playgrounds.json, two-sum/images.json, two-sum/e16f2192.png
 */
export async function fetchedFiles(): Promise<string[]> {
	const files = await Promise.all(
		(await slugs(FETCHED)).map(async (slug) =>
			(await readdir(path.join(FETCHED, slug)))
				.filter((name) => !name.endsWith(PART))
				.map((name) => path.join(slug, name)),
		),
	);
	return files.flat();
}

/**
 * Uploads the scraped file to the bucket, replacing its copy there; throws for an unknown type:
 *   two-sum/e16f2192.png → questions/leetcode/two-sum/e16f2192.png, as image/png
 */
export async function upload({ name, client }: Bucket, file: string) {
	const contentType = CONTENT_TYPES[path.extname(file).slice(1)];
	if (contentType === undefined) throw new Error(`${file} has no known content type`);
	const command = new PutObjectCommand({
		Bucket: name,
		Key: `${PREFIX}/${file}`,
		Body: await readFile(path.join(FETCHED, file)),
		ContentType: contentType,
	});
	await client.send(command);
}
