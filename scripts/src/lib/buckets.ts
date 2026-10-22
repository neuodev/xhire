/**
 * The buckets the scripts move files between, the local one or a remote one (production's R2 by
 * default), and the helpers to list them and work through their files a few at a time.
 */

import { paginateListObjectsV2, S3Client } from "@aws-sdk/client-s3";
import { batch } from "@xhire/common";
import { z } from "zod";

import { flags } from "@/lib/args";
import { settings } from "@/lib/env";
import { retrying } from "@/lib/retry";

/** The bucket web keeps its files in, in production and locally. */
const BUCKET = "xhire";

/** How many files go up, come down, or are deleted at once. */
const PARALLEL_REQUESTS = 8;

/** R2 takes any region and routes by the endpoint, but the S3 client still needs one named. */
const REGION = "auto";

/** A bucket over the S3 API: its name, and a client signed with keys that reach it. */
export type Bucket = { name: string; client: S3Client };

/** The S3 keys requests are signed with, from scripts/.env. */
const CredentialsSchema = z.strictObject({
	accessKeyId: z.string().min(1),
	secretAccessKey: z.string().min(1),
});

/** Production's Cloudflare account, from scripts/.env. */
const AccountSchema = z.strictObject({ accountId: z.string().min(1) });

/** A bucket's address and keys. */
type Address = { endpoint: string; name: string; credentials: z.infer<typeof CredentialsSchema> };

/** r2dev, which serves the local bucket (`docker compose up r2dev`) and takes any keys. */
const LOCAL: Address = {
	endpoint: "http://localhost:9100",
	name: BUCKET,
	credentials: { accessKeyId: "devkey", secretAccessKey: "secret" },
};

/** The bucket, addressed as <endpoint>/<bucket>/<key> (path style): r2dev needs it, R2 takes it. */
function connect({ endpoint, name, credentials }: Address): Bucket {
	const client = new S3Client({ region: REGION, endpoint, forcePathStyle: true, credentials });
	return { name, client };
}

/** Production's R2 endpoint, from CLOUDFLARE_ACCOUNT_ID. */
function productionEndpoint(): string {
	const { accountId } = settings(AccountSchema, () => ({
		accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
	}));
	return `https://${accountId}.r2.cloudflarestorage.com`;
}

/** The local bucket `pnpm web dev` reads. */
export function localBucket(): Bucket {
	return connect(LOCAL);
}

/**
 * With --remote, the bucket at --endpoint named --bucket, signed with R2_ACCESS_KEY_ID and
 * R2_SECRET_ACCESS_KEY; without them, production's R2 and its xhire bucket. Else the local bucket.
 */
export function chooseBucket(usage: string): Bucket {
	const { remote, endpoint, bucket } = flags(usage, {
		remote: { type: "boolean", default: false },
		endpoint: { type: "string" },
		bucket: { type: "string", default: BUCKET },
	});
	if (!remote) return localBucket();
	const credentials = settings(CredentialsSchema, () => ({
		accessKeyId: process.env.R2_ACCESS_KEY_ID,
		secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
	}));
	return connect({ endpoint: endpoint ?? productionEndpoint(), name: bucket, credentials });
}

/** Every key in the bucket under the prefix, page by page. */
export async function list({ name, client }: Bucket, prefix: string): Promise<string[]> {
	const pages = paginateListObjectsV2({ client }, { Bucket: name, Prefix: prefix });
	const keys: string[] = [];
	for await (const { Contents = [] } of pages) {
		keys.push(...Contents.map(({ Key }) => Key).filter((key) => key !== undefined));
	}
	return keys;
}

/** Runs the task on each item, PARALLEL_REQUESTS at a time, each retried on its own. */
export async function each<T>(items: T[], task: (item: T) => Promise<void>) {
	for (const group of batch(items, PARALLEL_REQUESTS)) {
		await Promise.all(group.map((item) => retrying(() => task(item))));
	}
}
