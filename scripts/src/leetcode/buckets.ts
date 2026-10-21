/**
 * The buckets that hold the packaged questions, under questions/leetcode/<slug>/: production's R2
 * and the local one, and the helpers backup and sync move files between them with.
 */

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PutObjectCommand, paginateListObjectsV2, S3Client } from "@aws-sdk/client-s3";
import { batch } from "@xhire/common";
import { z } from "zod";

import { IMAGE_TYPES, PACKAGED, PART, slugs } from "@/leetcode/copy";
import { settings } from "@/lib/env";
import { retrying } from "@/lib/retry";

/** Where the questions are in a bucket, a folder per provider. */
export const PREFIX = "questions/leetcode";

/** How many files go up, come down, or are deleted at once. */
const PARALLEL_REQUESTS = 8;

/** Each file's content type, by extension. */
const CONTENT_TYPES: Record<string, string> = { json: "application/json", ...IMAGE_TYPES };

/** The bucket web keeps its files in, in production and locally. */
export const BUCKET = "xhire";

/** R2 takes any region and routes by the endpoint, but the S3 client still needs one named. */
const REGION = "auto";

/** r2dev, which serves the local bucket (`docker compose up r2dev`) and takes any keys. */
const LOCAL = {
	endpoint: "http://localhost:9100",
	credentials: { accessKeyId: "devkey", secretAccessKey: "secret" },
};

/** Production's account and an R2 API token's S3 keys, from scripts/.env. */
const ProductionSchema = z.strictObject({
	accountId: z.string().min(1),
	accessKeyId: z.string().min(1),
	secretAccessKey: z.string().min(1),
});

/** The S3 keys requests are signed with. */
type Credentials = { accessKeyId: string; secretAccessKey: string };

/** A client addressing objects as <endpoint>/<bucket>/<key> (path style), which r2dev needs. */
function client({ endpoint, credentials }: { endpoint: string; credentials: Credentials }) {
	return new S3Client({ region: REGION, endpoint, forcePathStyle: true, credentials });
}

/** Production's R2. */
export function productionBucket(): S3Client {
	const { accountId, ...credentials } = settings(ProductionSchema, () => ({
		accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
		accessKeyId: process.env.R2_ACCESS_KEY_ID,
		secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
	}));
	return client({ endpoint: `https://${accountId}.r2.cloudflarestorage.com`, credentials });
}

/** The local bucket `pnpm web dev` reads. */
export function localBucket(): S3Client {
	return client(LOCAL);
}

/** Every key in BUCKET under the prefix, page by page. */
export async function list(bucket: S3Client, prefix: string): Promise<string[]> {
	const pages = paginateListObjectsV2({ client: bucket }, { Bucket: BUCKET, Prefix: prefix });
	const keys: string[] = [];
	for await (const { Contents = [] } of pages) {
		keys.push(...Contents.map(({ Key }) => Key).filter((key) => key !== undefined));
	}
	return keys;
}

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
export async function upload(bucket: S3Client, file: string) {
	const contentType = CONTENT_TYPES[path.extname(file).slice(1)];
	if (contentType === undefined) throw new Error(`${file} has no known content type`);
	const command = new PutObjectCommand({
		Bucket: BUCKET,
		Key: `${PREFIX}/${file}`,
		Body: await readFile(path.join(PACKAGED, file)),
		ContentType: contentType,
	});
	await bucket.send(command);
}

/** Runs the task on each item, PARALLEL_REQUESTS at a time, each retried on its own. */
export async function each<T>(items: T[], task: (item: T) => Promise<void>) {
	for (const group of batch(items, PARALLEL_REQUESTS)) {
		await Promise.all(group.map((item) => retrying(() => task(item))));
	}
}
