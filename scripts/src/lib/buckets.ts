/**
 * The buckets backup writes to, over the S3 API: the local one r2dev serves when scripts/.env holds
 * r2dev's keys, else every deployment's on production's R2, and the helpers that move files into
 * them. Each is a bucket web keeps its files in, named with their addresses in @xhire/common
 * (hosts.ts, storage.ts's BUCKET_BY_DEPLOYMENT), so none is a setting. Sync reads main's with
 * wrangler instead (lib/archive.ts).
 *
 * A backup sends only what changed, and sends it once:
 *   - this machine's files go up to main's bucket alone, and only those whose content differs from
 *     the bucket's copy (findChanged): a second run with nothing new uploads nothing;
 *   - every other deployment's bucket is then made a copy of main's folder by R2 itself
 *     (copyBetween), one small request per changed file, its bytes never leaving R2;
 *   - requests run PARALLEL_REQUESTS at a time, a new one starting as soon as any ends (mapInPool).
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
	CopyObjectCommand,
	DeleteObjectCommand,
	paginateListObjectsV2,
	S3Client,
} from "@aws-sdk/client-s3";
import {
	BUCKET_BY_DEPLOYMENT,
	type BucketName,
	DEPLOYMENTS,
	HOSTS_BY_ENVIRONMENT,
} from "@xhire/common";
import { filter, flatMap, fromEntries, isDefined, keys, map, pipe, times, zip } from "remeda";
import { z } from "zod";

import { readSettings } from "@/lib/env";
import { retry } from "@/lib/retry";
import { mapInSequence } from "@/lib/sequence";

/**
 * How many requests are out at once: the S3 client's own limit of connections to one host
 * (@smithy/node-http-handler's maxSockets, 50), so none waits in its queue for a socket.
 */
const PARALLEL_REQUESTS = 50;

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

/**
 * The buckets a backup writes: main's, which this machine's files go up to, and the other
 * deployments', which R2 copies main's into after (copyBetween).
 */
export type Buckets = {
	/** Main's bucket, `xhire`, on r2dev or on R2. */
	main: Bucket;
	/** Every other deployment's on R2 (`xhire-preview`); none locally, which has main's alone. */
	copies: Bucket[];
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
 * The buckets R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY in scripts/.env reach: the local one
 * `pnpm web dev` reads for r2dev's keys, which ./start.sh fills in; every deployment's on
 * production's R2 for an R2 API token's, which must reach them all. Says which, as nothing on the
 * command line does:
 *   r2dev's keys       → { main: xhire on r2dev, copies: [] }
 *   an R2 token's keys → { main: xhire on R2, copies: [xhire-preview on R2] }
 */
export function chooseBuckets(): Buckets {
	const credentials = readSettings(CredentialsSchema, () => ({
		accessKeyId: process.env.R2_ACCESS_KEY_ID,
		secretAccessKey: process.env.R2_SECRET_ACCESS_KEY,
	}));
	if (isLocal(credentials)) {
		console.log("using the local bucket: scripts/.env holds r2dev's keys");
		return { main: connect({ address: LOCAL, name: BUCKET_BY_DEPLOYMENT.main }), copies: [] };
	}
	console.log("using production's R2, every deployment's bucket, with the keys in scripts/.env");
	const address = { endpoint: HOSTS_BY_ENVIRONMENT.production.r2, credentials };
	return {
		main: connect({ address, name: BUCKET_BY_DEPLOYMENT.main }),
		copies: pipe(
			DEPLOYMENTS,
			filter((deployment) => deployment !== "main"),
			map((deployment) => connect({ address, name: BUCKET_BY_DEPLOYMENT[deployment] })),
		),
	};
}

/** An object as a listing shows it: its key and ETag, either missing on a malformed one. */
type Listed = { Key?: string; ETag?: string };

/** A page of a listing, as S3 sends it: its objects, none when the prefix holds none. */
type Page = { Contents?: Listed[] };

/**
 * The object's key and ETag, the ETag without the quotes S3 sends it in; nothing for an object
 * missing either:
 *   { Key: "questions/leetcode/two-sum/question.json", ETag: "\"5d41…\"" } → [that key, "5d41…"]
 */
function readEtag(object: Listed): [string, string] | undefined {
	if (object.Key === undefined || object.ETag === undefined) return undefined;
	return [object.Key, object.ETag.replaceAll('"', "")];
}

/**
 * The keys and ETags on a page of a listing; none for a page S3 sends with no objects:
 *   { Contents: [{ Key: "…/question.json", ETag: "\"5d41…\"" }] } → [["…/question.json", "5d41…"]]
 *   {} → []
 */
function readEtags(page: Page): [string, string][] {
	if (page.Contents === undefined) return [];
	return pipe(page.Contents, map(readEtag), filter(isDefined));
}

/**
 * Every object in the bucket under the prefix, page by page: its ETag by its key. An object put
 * whole has the MD5 of its content as its ETag, on R2 as on r2dev, which findChanged and
 * copyBetween compare:
 *   "questions/leetcode/" → { "questions/leetcode/two-sum/question.json": "5d41…", … }
 */
export async function listEtags(bucket: Bucket, prefix: string): Promise<Record<string, string>> {
	const pages = await Array.fromAsync(
		paginateListObjectsV2({ client: bucket.client }, { Bucket: bucket.name, Prefix: prefix }),
	);
	return fromEntries(flatMap(pages, readEtags));
}

/**
 * The MD5 of the file's content, in hex, as S3 gives it as the ETag of an object put whole:
 *   a file holding "hello" → "5d41402abc4b2a76b9719d911017c592"
 */
async function hashFile(file: string): Promise<string> {
	return createHash("md5")
		.update(await readFile(file))
		.digest("hex");
}

/**
 * The files, relative to the folder, whose content the bucket lacks under the prefix: missing
 * there, or there with an ETag other than their MD5. Checked PARALLEL_REQUESTS at a time, as a
 * folder holds thousands of files, more than a process may hold open at once.
 *   dir tmp/leetcode/raw, prefix questions/leetcode, files [two-sum/question.json, two-sum/a.png]:
 *   the bucket holding two-sum/question.json with the same MD5 and no two-sum/a.png
 *   → [two-sum/a.png]
 */
async function findChanged({
	bucket,
	prefix,
	dir,
	files,
}: {
	bucket: Bucket;
	prefix: string;
	dir: string;
	files: string[];
}): Promise<string[]> {
	const etagByKey = await listEtags(bucket, `${prefix}/`);
	const hashes = await mapInPool(files, (file) => hashFile(path.join(dir, file)));
	return pipe(
		zip(files, hashes),
		filter(([file, hash]) => etagByKey[`${prefix}/${file}`] !== hash),
		map(([file]) => file),
	);
}

/**
 * Runs the task on each item, PARALLEL_REQUESTS at a time, each retried on its own (lib/retry.ts):
 * as soon as one ends, the next item waiting starts, so a slow one holds up none of the others.
 * Their results, in the items' order; the first failure, after its retries, is thrown.
 *   120 items → 50 start, then the 51st the moment any of them ends, and so on
 *   await mapInPool(["a", "bb"], async (slug) => slug.length) → [1, 2]
 */
export async function mapInPool<T, R>(items: T[], task: (item: T) => Promise<R>): Promise<R[]> {
	/** The items not yet started, by index, shared by the pool's slots: each takes the next one. */
	const waiting = items.entries();
	const results: R[] = [];

	/** One slot of the pool: runs the next item waiting, until none is left. */
	async function work(): Promise<void> {
		for (const [index, item] of waiting) results[index] = await retry(() => task(item));
	}

	await Promise.all(times(PARALLEL_REQUESTS, work));
	return results;
}

/**
 * Uploads every file with `upload` (mapInPool), printing a line each time another FILES_PER_LINE
 * are up, and once all are:
 *   450 files → "uploaded 200 of 450", "uploaded 400 of 450", then "uploaded 450 of 450"
 */
async function uploadAll({
	files,
	upload,
}: {
	files: string[];
	upload: (file: string) => Promise<void>;
}): Promise<void> {
	/** How many are up so far, counted as each ends, in whatever order they end. */
	let uploaded = 0;
	await mapInPool(files, async (file) => {
		await upload(file);
		uploaded += 1;
		const due = uploaded % FILES_PER_LINE === 0 || uploaded === files.length;
		if (due) console.log(`uploaded ${uploaded} of ${files.length}`);
	});
}

/**
 * Uploads the files, relative to the folder, that the bucket lacks under the prefix (findChanged)
 * with `upload`, and says how many that was:
 *   19,978 files, 12 new since the last backup → "12 of 19978 files changed in xhire", then 12
 *   uploads;  none new → "0 of 19978 files changed in xhire", and no upload
 */
export async function uploadChanged({
	bucket,
	prefix,
	dir,
	files,
	upload,
}: {
	bucket: Bucket;
	prefix: string;
	dir: string;
	files: string[];
	upload: (file: string) => Promise<void>;
}): Promise<void> {
	const changed = await findChanged({ bucket, prefix, dir, files });
	console.log(`${changed.length} of ${files.length} files changed in ${bucket.name}`);
	await uploadAll({ files: changed, upload });
}

/**
 * The object's key as an S3 copy source names it, `<bucket>/<key>`, each part of the key
 * URL-encoded:
 *   xhire, questions/leetcode/two-sum/a b.png → "xhire/questions/leetcode/two-sum/a%20b.png"
 */
function formatSource({ bucket, key }: { bucket: Bucket; key: string }): string {
	const encoded = map(key.split("/"), encodeURIComponent).join("/");
	return `${bucket.name}/${encoded}`;
}

/**
 * Makes everything under the prefix in `to` a copy of `from`'s, by R2 itself (CopyObject), so no
 * byte goes through this machine: each object `from` has that `to` lacks or holds with another
 * ETag is copied, its content type and all; each object `to` has under the prefix that `from`
 * lacks is deleted. A prefix may be one key whole, an archive's. Says what it did:
 *   from xhire holding a.json and b.json, to xhire-preview holding b.json as it was and c.json
 *   → a.json copied, c.json deleted: "copied 1 and deleted 1 under questions/leetcode/ in
 *   xhire-preview"
 */
export async function copyBetween({
	from,
	to,
	prefix,
}: {
	from: Bucket;
	to: Bucket;
	prefix: string;
}): Promise<void> {
	/** Both buckets' objects under the prefix, and what `to` lacks of `from`'s and has beyond them. */
	const [source, target] = await Promise.all([listEtags(from, prefix), listEtags(to, prefix)]);
	const changed = filter(keys(source), (key) => target[key] !== source[key]);
	const extra = filter(keys(target), (key) => source[key] === undefined);

	/** Each changed object copied by R2 from `from`, each extra one deleted from `to`. */
	await mapInPool(changed, async (key) => {
		const command = new CopyObjectCommand({
			Bucket: to.name,
			Key: key,
			CopySource: formatSource({ bucket: from, key }),
		});
		await to.client.send(command);
	});
	await mapInPool(extra, async (key) => {
		await to.client.send(new DeleteObjectCommand({ Bucket: to.name, Key: key }));
	});
	console.log(`copied ${changed.length} and deleted ${extra.length} under ${prefix} in ${to.name}`);
}

/**
 * Makes every copy's objects under each prefix a copy of main's (copyBetween), one copy and one
 * prefix after another:
 *   { main: xhire, copies: [xhire-preview] }, [questions/leetcode/, questions/leetcode.tar.gz]
 *   → xhire-preview's questions/leetcode/ and questions/leetcode.tar.gz as xhire's
 */
export async function copyToCopies({
	buckets,
	prefixes,
}: {
	buckets: Buckets;
	prefixes: string[];
}): Promise<void> {
	await mapInSequence(buckets.copies, (to) =>
		mapInSequence(prefixes, (prefix) => copyBetween({ from: buckets.main, to, prefix })),
	);
}
