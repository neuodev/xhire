/**
 * Where the packaged questions sit in a bucket, under questions/leetcode/<slug>/, and the helpers
 * backup and sync move them with.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand } from "@aws-sdk/client-s3";

import { IMAGE_TYPES, PACKAGED } from "@/leetcode/copy";
import type { Bucket } from "@/lib/buckets";
import { PART, slugs } from "@/lib/files";

/** Where the questions are in a bucket, a folder per provider. */
export const PREFIX = "questions/leetcode";

/** Each file's content type, by extension. */
const CONTENT_TYPES: Record<string, string> = { json: "application/json", ...IMAGE_TYPES };

/** Every packaged file, relative to PACKAGED: two-sum/question.json. Skips unfinished writes. */
export async function packagedFiles(): Promise<string[]> {
	const files = await Promise.all(
		(await slugs(PACKAGED)).map(async (slug) =>
			(await readdir(path.join(PACKAGED, slug)))
				.filter((name) => !name.endsWith(PART))
				.map((name) => path.join(slug, name)),
		),
	);
	return files.flat();
}

/** Uploads the packaged file to the bucket, replacing its copy there; throws for an unknown type. */
export async function upload({ name, client }: Bucket, file: string) {
	const contentType = CONTENT_TYPES[path.extname(file).slice(1)];
	if (contentType === undefined) throw new Error(`${file} has no known content type`);
	const command = new PutObjectCommand({
		Bucket: name,
		Key: `${PREFIX}/${file}`,
		Body: await readFile(path.join(PACKAGED, file)),
		ContentType: contentType,
	});
	await client.send(command);
}
