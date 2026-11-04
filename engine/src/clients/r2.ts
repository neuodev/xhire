/**
 * R2, the bucket web keeps its files in, reached from outside Workers over its S3 API
 * (config.r2): R2's own endpoint in production; locally r2dev, which serves the same API over
 * the files `pnpm web dev` keeps its bucket in, so the engine reads the CVs uploaded there, and
 * what it writes (the prompts Clef read, the plans, offloaded payloads) is there for web too.
 *
 *   await putObject({ key: "prompts/0b6f…/cv.txt", bytes, contentType: "text/plain" });
 *   await getObject("prompts/0b6f…/cv.txt")   // the bytes, or null for no such key
 *   await downloadObject({ key: "applications/0b6f…/assessment/repo.bundle", file })   // false for no such key
 *   await listKeys("applications/0b6f…/interviews/screening/")   // every key under it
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
import { once, safe } from "@xhire/common";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/** R2 takes any region and routes by the endpoint, but the S3 client still needs one named. */
const R2_REGION = "auto";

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

/** The object's bytes, or null when the bucket holds no such key. */
export async function getObject(key: string): Promise<Uint8Array | null> {
	const body = await read(key);
	if (body === null) return null;
	return await body.transformToByteArray();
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
	key: string;
	file: string;
	signal?: AbortSignal;
}): Promise<boolean> {
	const body = await read(key);
	if (body === null) return false;
	if (!(body instanceof Readable)) throw new Error(`R2 answered no stream for ${key}`);
	await pipeline(body, createWriteStream(file), { signal });
	return true;
}

/**
 * The object's body, or null when the bucket holds no such key. A request R2 refuses (bad keys,
 * no such bucket) fails without retry; a passing failure is retried by the activity.
 */
async function read(key: string) {
	const { bucket } = config.r2();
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
	const { bucket } = config.r2();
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

/** Stores the object under the key, replacing any there, with its content type. */
export async function putObject({
	key,
	bytes,
	contentType,
}: {
	key: string;
	bytes: Uint8Array;
	contentType: string;
}): Promise<void> {
	const { bucket } = config.r2();
	const result = await safe(() =>
		client().send(
			new PutObjectCommand({ Bucket: bucket, Key: key, Body: bytes, ContentType: contentType }),
		),
	);
	if (result.errored()) throw rejected(result.error());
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
