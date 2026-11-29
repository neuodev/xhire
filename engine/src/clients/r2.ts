/**
 * R2, the bucket web keeps its files in, reached from outside Workers over its S3 API
 * (config.r2): R2's own endpoint in production; locally r2dev, which serves the same API over
 * the files `pnpm web dev` keeps its bucket in, so the engine reads the CVs uploaded there, and
 * what it writes (the prompts Clef read, the plans, offloaded payloads) is there for web too.
 *
 *   await putObject({ key: "prompts/0b6f…/cv.txt", bytes, contentType: "text/plain" });
 *   await putText({ key: "prompts/0b6f…/cv.txt", text: "# Job" });
 *   await putJson({ key: "prompts/0b6f…/schema.json", value: { type: "object" } });
 *   await getObject("prompts/0b6f…/cv.txt")   // the bytes, or null for no such key
 *   await readR2File("prompts/0b6f…/cv.txt")  // "# Job", or null for no such key
 *   await downloadObject({ key: "applications/0b6f…/assessment/repo.bundle", file })   // false for no such key
 *   await listKeys("applications/0b6f…/interviews/screening/")   // every key under it
 *
 * Each call reaches the bucket of the running activity's deployment (readDeploymentBucket): main's
 * `xhire`, or preview's `xhire-preview`. The payload codec, which runs outside any activity, names
 * its bucket itself (codec/index.ts).
 */
import { createWriteStream } from "node:fs";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import {
	GetObjectCommand,
	ListObjectsV2Command,
	NoSuchKey,
	PutObjectCommand,
	S3Client,
	S3ServiceException,
} from "@aws-sdk/client-s3";
import { BUCKET_BY_DEPLOYMENT, type BucketName, once, safe } from "@xhire/common";

import { failure } from "@/clients/failure";
import { config } from "@/config";
import { readCurrentDeployment } from "@/deployment";

/** R2 takes any region and routes by the endpoint, but the S3 client still needs one named. */
const R2_REGION = "auto";

/** How text is stored. */
const TEXT_TYPE = "text/plain; charset=utf-8";

/** How JSON is stored. */
export const JSON_TYPE = "application/json";

/** The indent JSON is written with, for a person to read it. */
const JSON_INDENT = 2;

/** Turns text into the UTF-8 bytes the bucket keeps. */
const encoder = new TextEncoder();

/**
 * The S3 client, made once. Addressed as <endpoint>/<bucket>/<key> (path style), which r2dev
 * needs and R2 takes.
 */
const client = once(() => {
	const { endpoint, accessKeyId, secretAccessKey } = config.r2();
	return new S3Client({
		region: R2_REGION,
		endpoint,
		forcePathStyle: true,
		credentials: { accessKeyId, secretAccessKey },
	});
});

/**
 * The bucket of the running activity's deployment (deployment.ts), where every call reads and
 * writes unless told another:
 *   an activity of preview:application-0b6f… → xhire-preview
 *   an activity of main:job-7c9e…            → xhire
 *   development                              → xhire, r2dev's
 */
export function readDeploymentBucket(): BucketName {
	return BUCKET_BY_DEPLOYMENT[readCurrentDeployment()];
}

/**
 * The object's bytes, or null when the bucket holds no such key: the running activity's
 * deployment's bucket unless `bucket` names another.
 */
export async function getObject(
	key: string,
	bucket: BucketName = readDeploymentBucket(),
): Promise<Uint8Array | null> {
	const body = await read(key, bucket);
	if (body === null) return null;
	return await body.transformToByteArray();
}

/**
 * Downloads the file under the key and gives its contents as a string; null for no key (a source not
 * analyzed, or analyzed with nothing to read), or a key the bucket does not hold.
 */
export async function readR2File(key: string | null | undefined): Promise<string | null> {
	if (key === null || key === undefined) return null;
	const body = await read(key, readDeploymentBucket());
	if (body === null) return null;
	return await body.transformToString();
}

/**
 * Streams the object into `file`, never holding it whole in memory, as a repository's bundle may
 * run to hundreds of MB; `signal` stops it, as when the activity times out. False when the bucket
 * holds no such key.
 */
export async function downloadObject({
	key,
	file,
	signal,
}: {
	/** The object to read. */
	key: string;
	/** Where to write it. */
	file: string;
	/** Stops the download. */
	signal?: AbortSignal;
}): Promise<boolean> {
	const body = await read(key, readDeploymentBucket());
	if (body === null) return false;
	if (!(body instanceof Readable)) throw new Error(`R2 answered no stream for ${key}`);
	await pipeline(body, createWriteStream(file), { signal });
	return true;
}

/**
 * The object's body, or null when the bucket holds no such key. A request R2 refuses (bad keys,
 * no such bucket) fails without retry; a passing failure is retried by the activity.
 */
async function read(key: string, bucket: BucketName) {
	const result = await safe(() =>
		client().send(new GetObjectCommand({ Bucket: bucket, Key: key })),
	);
	if (result.errored()) {
		const error = result.error();
		if (error instanceof NoSuchKey) return null;
		throw rejected(error);
	}
	const { Body } = result.unwrap();
	if (Body === undefined) throw new Error(`R2 answered no body for ${key}`);
	return Body;
}

/** Every key under `prefix`, following S3's pages from the token `after`, in name order. */
export async function listKeys(prefix: string, after?: string): Promise<string[]> {
	const bucket = readDeploymentBucket();
	const result = await safe(() =>
		client().send(
			new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: after }),
		),
	);
	if (result.errored()) throw rejected(result.error());
	const page = result.unwrap();

	/** S3 leaves `Contents` out of a page with no keys, and gives a next token only with more to read. */
	const keys = page.Contents?.flatMap((object) => object.Key ?? []) ?? [];
	if (page.NextContinuationToken === undefined) return keys;
	return [...keys, ...(await listKeys(prefix, page.NextContinuationToken))];
}

/**
 * Stores the object under the key, replacing any there, with its content type, in the running
 * activity's deployment's bucket unless `bucket` names another.
 */
export async function putObject({
	key,
	bytes,
	contentType,
	bucket = readDeploymentBucket(),
}: {
	/** Where it goes. */
	key: string;
	/** What it holds. */
	bytes: Uint8Array;
	/** How it is served. */
	contentType: string;
	bucket?: BucketName;
}): Promise<void> {
	const result = await safe(() =>
		client().send(
			new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType }),
		),
	);
	if (result.errored()) throw rejected(result.error());
}

/** Stores text under the key as UTF-8, replacing any there; plain text unless told otherwise. */
export async function putText({
	key,
	text,
	contentType = TEXT_TYPE,
}: {
	/** Where it goes. */
	key: string;
	/** What it says. */
	text: string;
	/** How it is served. */
	contentType?: string;
}): Promise<void> {
	await putObject({ key, bytes: encoder.encode(text), contentType });
}

/** Stores a value under the key as indented JSON, replacing any there. */
export async function putJson({
	key,
	value,
}: {
	/** Where it goes. */
	key: string;
	/** What to write as JSON. */
	value: unknown;
}): Promise<void> {
	await putText({ key, text: JSON.stringify(value, null, JSON_INDENT), contentType: JSON_TYPE });
}

/**
 * The error an activity throws for a failed request (clients/failure.ts): non-retryable
 * R2RequestRejected for a permanent status (403, 404 bucket), the error as it is otherwise.
 */
function rejected(error: Error): Error {
	if (!(error instanceof S3ServiceException)) return error;
	const status = error.$metadata.httpStatusCode;
	if (status === undefined) return error;
	return failure({
		service: "R2",
		type: "R2RequestRejected",
		status,
		detail: `${error.name}: ${error.message}`,
	});
}
