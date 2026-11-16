/**
 * The buckets backup writes to, over the S3 API: the local one r2dev serves when scripts/.env holds
 * r2dev's keys, else every deployment's on production's R2 (main's and preview's), and the helpers
 * to list one and work through its files a few at a time. Each is a bucket web keeps its files in,
 * named with their addresses in @xhire/common (hosts.ts, storage.ts's BUCKET_BY_DEPLOYMENT), so none is a
 * setting. Sync reads main's with wrangler instead (lib/archive.ts).
 */
import { paginateListObjectsV2, S3Client } from "@aws-sdk/client-s3";
import {
	BUCKET_BY_DEPLOYMENT,
	type BucketName,
	DEPLOYMENTS,
	HOSTS_BY_ENVIRONMENT,
} from "@xhire/common";
import { chunk, filter, flatMap, isDefined, map, pipe } from "remeda";
import { z } from "zod";

import { readSettings } from "@/lib/env";
import { retry } from "@/lib/retry";
import { mapInSequence } from "@/lib/sequence";

/** How many files go up, come down, or are deleted at once. */
const PARALLEL_REQUESTS = 8;

/** How many files a backup uploads between two progress lines. */
const FILES_PER_LINE = 200;

/** R2 takes any region and routes by the endpoint, but the S3 client still needs one named. */
const REGION = "auto";

/** A bucket over the S3 API: its name, and a client signed with keys that reach it. */
export type Bucket = {
	/** The bucket's name (BUCKET_BY_DEPLOYMENT): `xhire` locally; `xhire` or `xhire-preview` on R2. */
	name: BucketName;
	/** The S3 client its requests go through. */
	client: S3Client;
};

/** The S3 keys a bucket is signed with, from scripts/.env: both, neither empty. */
const CredentialsSchema = z.strictObject({
	accessKeyId: z.string().min(1),
	secretAccessKey: z.string().min(1),
});

/** The S3 keys a bucket is signed with, under the S3 client's names for them. */
type Credentials = z.infer<typeof CredentialsSchema>;

/** A bucket's address and keys. */
type Address = {
	/** Its S3 API's origin: http://localhost:9100 for r2dev. */
	endpoint: string;
	/** The keys its requests are signed with. */
	credentials: Credentials;
};

/** r2dev, which serves the local bucket (`docker compose up r2dev`) and takes these keys. */
const LOCAL: Address = {
	endpoint: HOSTS_BY_ENVIRONMENT.development.r2,
	credentials: { accessKeyId: "devkey", secretAccessKey: "secret" },
};

/**
 * The bucket named `name` at the address, addressed as <endpoint>/<bucket>/<key> (path style):
 * r2dev needs it, R2 takes it.
 */
function connect({ address, name }: { address: Address; name: BucketName }): Bucket {
	const client = new S3Client({
		region: REGION,
		endpoint: address.endpoint,
		forcePathStyle: true,
		credentials: address.credentials,
	});
	return { name, client };
}

/**
 * Whether the keys are r2dev's own, which no R2 API token has:
 *   { devkey, secret } → true;  an R2 token's { a1b2…, 9f8e… } → false
 */
function isLocal(credentials: Credentials): boolean {
	return (
		credentials.accessKeyId === LOCAL.credentials.accessKeyId &&
		credentials.secretAccessKey === LOCAL.credentials.secretAccessKey
	);
}

/**
 * The buckets R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in scripts/.env reach, which a backup
 * writes one after another: the local one `pnpm web dev` reads for r2dev's keys, which ./start.sh
 * fills in; every deployment's on production's R2 for an R2 API token's, which must reach both.
 * Says which, as nothing on the command line does:
 *   r2dev's keys       → [xhire, on r2dev]
 *   an R2 token's keys → [xhire, xhire-preview, on R2]
 */
export function chooseBuckets(): Bucket[] {
	const credentials = readSettings(CredentialsSchema, () => ({
		accessKeyId: process.env.R2_ACCESS_KEY_ID,
		secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
	}));
	if (isLocal(credentials)) {
		console.log("using the local bucket: scripts/.env holds r2dev's keys");
		return [connect({ address: LOCAL, name: BUCKET_BY_DEPLOYMENT.main })];
	}
	console.log("using production's R2, every deployment's bucket, with the keys in scripts/.env");
	const address = { endpoint: HOSTS_BY_ENVIRONMENT.production.r2, credentials };
	return map(DEPLOYMENTS, (deployment) =>
		connect({ address, name: BUCKET_BY_DEPLOYMENT[deployment] }),
	);
}

/** A page of a listing, as S3 sends it: its objects, none when the prefix holds none. */
type Page = { Contents?: { Key?: string }[] };

/**
 * The keys on a page of a listing; none for a page S3 sends with no objects:
 *   { Contents: [{ Key: "questions/leetcode/two-sum/question.json" }] } → [that key];  {} → []
 */
function keysOf(page: Page): string[] {
	if (page.Contents === undefined) return [];
	return pipe(
		page.Contents,
		map((object) => object.Key),
		filter(isDefined),
	);
}

/**
 * Every key in the bucket under the prefix, page by page:
 *   "questions/leetcode/" → ["questions/leetcode/two-sum/question.json", …]
 */
export async function list(bucket: Bucket, prefix: string): Promise<string[]> {
	const pages = await Array.fromAsync(
		paginateListObjectsV2({ client: bucket.client }, { Bucket: bucket.name, Prefix: prefix }),
	);
	return flatMap(pages, keysOf);
}

/**
 * Runs the task on each item, PARALLEL_REQUESTS at a time, each retried on its own (lib/retry.ts);
 * a group starts once the one before it is done, so no more requests are out at once:
 *   20 items → 3 groups of 8, 8 and 4
 */
export async function runInGroups<T>(items: T[], task: (item: T) => Promise<void>): Promise<void> {
	await mapInSequence(chunk(items, PARALLEL_REQUESTS), (group) =>
		Promise.all(map(group, (item) => retry(() => task(item)))),
	);
}

/**
 * Uploads every file with `upload` (runInGroups), printing a line per FILES_PER_LINE uploaded:
 *   450 files → "uploaded 200 of 450", "uploaded 400 of 450", then "uploaded 450 of 450"
 */
export async function uploadAll({
	files,
	upload,
}: {
	files: string[];
	upload: (file: string) => Promise<void>;
}): Promise<void> {
	/**
	 * Each line's group uploaded, then counted: the files of the groups so far, the last one
	 * shorter. Group 1 of 450 → min(2 × 200, 450) = 400.
	 */
	const groups = [...chunk(files, FILES_PER_LINE).entries()];
	await mapInSequence(groups, async ([index, group]) => {
		await runInGroups(group, upload);
		console.log(
			`uploaded ${Math.min((index + 1) * FILES_PER_LINE, files.length)} of ${files.length}`,
		);
	});
}
