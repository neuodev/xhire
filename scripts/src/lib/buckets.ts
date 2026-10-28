/**
 * The bucket backup writes to, over the S3 API: the local one r2dev serves when scripts/.env
 * holds r2dev's keys, else production's R2, and the helpers to list it and work through its
 * files a few at a time. Both hold the one bucket web keeps its files in, so neither takes a
 * name or an address. Sync reads production's with wrangler instead (lib/archive.ts).
 */

import { paginateListObjectsV2, S3Client } from "@aws-sdk/client-s3";
import { batch } from "@xhire/common";
import { z } from "zod";

import { accountId } from "@/lib/cloudflare";
import { settings } from "@/lib/env";
import { retrying } from "@/lib/retry";

/** The bucket web keeps its files in, in production and locally, as web's wrangler.jsonc binds it. */
export const BUCKET = "xhire";

/** How many files go up, come down, or are deleted at once. */
const PARALLEL_REQUESTS = 8;

/** R2 takes any region and routes by the endpoint, but the S3 client still needs one named. */
const REGION = "auto";

/** A bucket over the S3 API: its name, and a client signed with keys that reach it. */
export type Bucket = { name: string; client: S3Client };

/** The S3 keys a bucket is signed with, from scripts/.env: both, neither empty. */
const CredentialsSchema = z.strictObject({
	accessKeyId: z.string().min(1),
	secretAccessKey: z.string().min(1),
});

/** The S3 keys a bucket is signed with. */
type Credentials = z.infer<typeof CredentialsSchema>;

/** A bucket's address and keys. */
type Address = { endpoint: string; credentials: Credentials };

/** r2dev, which serves the local bucket (`docker compose up r2dev`) and takes these keys. */
const LOCAL: Address = {
	endpoint: "http://localhost:9100",
	credentials: { accessKeyId: "devkey", secretAccessKey: "secret" },
};

/** The bucket, addressed as <endpoint>/<bucket>/<key> (path style): r2dev needs it, R2 takes it. */
function connect({ endpoint, credentials }: Address): Bucket {
	const client = new S3Client({ region: REGION, endpoint, forcePathStyle: true, credentials });
	return { name: BUCKET, client };
}

/**
 * Production's R2 endpoint, for the account web's wrangler.jsonc deploys to:
 *   account_id 71ff617a… → https://71ff617a….r2.cloudflarestorage.com
 */
function productionEndpoint(): string {
	return `https://${accountId()}.r2.cloudflarestorage.com`;
}

/**
 * Whether the keys are r2dev's own, which no R2 API token has:
 *   { devkey, secret } → true;  an R2 token's { a1b2…, 9f8e… } → false
 */
function isLocal({ accessKeyId, secretAccessKey }: Credentials): boolean {
	const local = LOCAL.credentials;
	return accessKeyId === local.accessKeyId && secretAccessKey === local.secretAccessKey;
}

/**
 * The bucket R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in scripts/.env reach: the local one
 * `pnpm web dev` reads for r2dev's keys, which ./start.sh fills in; production's R2 for an R2
 * API token's. Says which, as nothing on the command line does.
 */
export function chooseBucket(): Bucket {
	const credentials = settings(CredentialsSchema, () => ({
		accessKeyId: process.env.R2_ACCESS_KEY_ID,
		secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
	}));
	if (isLocal(credentials)) {
		console.log("using the local bucket: scripts/.env holds r2dev's keys");
		return connect(LOCAL);
	}
	console.log("using production's R2, with the R2 API token's keys in scripts/.env");
	return connect({ endpoint: productionEndpoint(), credentials });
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

/**
 * Runs the task on each item, PARALLEL_REQUESTS at a time, each retried on its own: 20 items go
 * in 3 rounds of 8, 8 and 4.
 */
export async function each<T>(items: T[], task: (item: T) => Promise<void>) {
	for (const group of batch(items, PARALLEL_REQUESTS)) {
		await Promise.all(group.map((item) => retrying(() => task(item))));
	}
}
