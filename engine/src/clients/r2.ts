import { createHash, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { safe } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * R2, the bucket web keeps its files in, reached from outside Workers. In production over
 * Cloudflare's REST API, with the token the engine reaches D1 with; in development through the
 * files `pnpm web dev` keeps its local bucket in, so the engine reads the CVs uploaded there,
 * and what it writes (the prompts Clef read) is there for web too.
 */

/** How long fetching an object may take, in ms: a CV is at most 5 MB. */
const REQUEST_LIMIT_MS = 30_000;

/** The status, and R2's error code, of a request for a key the bucket does not hold. */
const NOT_FOUND = 404;
const NO_SUCH_KEY = 10007;

/** The errors in the REST API's envelope, which tell a missing key from a missing bucket. */
const ErrorsSchema = z.object({ errors: z.array(z.object({ code: z.number() })) });

/**
 * The object's bytes, or null when the bucket holds no such key. Where it is read from is set
 * by the engine's settings (config.bucket).
 */
export async function getObject(key: string): Promise<Uint8Array | null> {
	const settings = config.bucket();
	if (settings.kind === "local") {
		// A relative R2_DIR is resolved from engine/, as D1_FILE is.
		const dir = fileURLToPath(new URL(settings.dir, new URL("../../", import.meta.url)));
		return getLocalObject({ dir, bucket: settings.name, key });
	}
	const { accountId, token } = config.cloudflare();
	return getRemoteObject({ accountId, token, bucket: settings.name, key });
}

/**
 * Stores the object under the key, replacing any there, with its content type. Where it is
 * stored is set by the engine's settings (config.bucket), as for getObject.
 */
export async function putObject({
	key,
	bytes,
	contentType,
}: {
	key: string;
	bytes: Uint8Array<ArrayBuffer>;
	contentType: string;
}): Promise<void> {
	const settings = config.bucket();
	if (settings.kind === "local") {
		const dir = fileURLToPath(new URL(settings.dir, new URL("../../", import.meta.url)));
		return putLocalObject({ dir, bucket: settings.name, key, bytes, contentType });
	}
	const { accountId, token } = config.cloudflare();
	return putRemoteObject({ accountId, token, bucket: settings.name, key, bytes, contentType });
}

/** The REST API's address of an object: each segment of the key escaped, its slashes kept. */
function objectUrl({
	accountId,
	bucket,
	key,
}: {
	accountId: string;
	bucket: string;
	key: string;
}): string {
	const object = key.split("/").map(encodeURIComponent).join("/");
	return `https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects/${object}`;
}

/**
 * Stores the object over Cloudflare's REST API, as `wrangler r2 object put` does: the token
 * needs Workers R2 Storage Write. A refused request fails without retry.
 */
export async function putRemoteObject({
	accountId,
	token,
	bucket,
	key,
	bytes,
	contentType,
}: {
	accountId: string;
	token: string;
	bucket: string;
	key: string;
	bytes: Uint8Array<ArrayBuffer>;
	contentType: string;
}): Promise<void> {
	const response = await fetch(objectUrl({ accountId, bucket, key }), {
		method: "PUT",
		headers: { authorization: `Bearer ${token}`, "content-type": contentType },
		body: bytes,
		signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
	});
	if (response.ok) return;
	throw failure({
		service: "R2",
		type: "R2RequestRejected",
		status: response.status,
		detail: await response.text(),
	});
}

/** Whether a 404's body says the key is missing, rather than the bucket. */
function isMissingKey(body: string): boolean {
	const parsed = safe(() => ErrorsSchema.parse(JSON.parse(body)));
	return parsed.succeeded() && parsed.unwrap().errors.some(({ code }) => code === NO_SUCH_KEY);
}

/**
 * The object, read over Cloudflare's REST API, as `wrangler r2 object get` reads it; each
 * segment of the key is escaped, and its slashes kept: cvs/user_2Z…/0b6f….pdf. A missing key
 * is null; a missing bucket or a refused token fails without retry, like every permanent status.
 */
export async function getRemoteObject({
	accountId,
	token,
	bucket,
	key,
}: {
	accountId: string;
	token: string;
	bucket: string;
	key: string;
}): Promise<Uint8Array | null> {
	const response = await fetch(objectUrl({ accountId, bucket, key }), {
		headers: { authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
	});
	if (response.ok) return new Uint8Array(await response.arrayBuffer());
	const detail = await response.text();
	if (response.status === NOT_FOUND && isMissingKey(detail)) return null;
	throw failure({ service: "R2", type: "R2RequestRejected", status: response.status, detail });
}

/**
 * Where Miniflare keeps a local bucket, under its state's r2/ folder (web's
 * .wrangler/state/v3/r2):
 *
 *   miniflare-R2BucketObject/<hash>.sqlite   one per bucket: _mf_objects maps a key to a blob
 *   <bucket>/blobs/<blob id>                 the object's bytes
 *
 * Miniflare's own layout, not an API: a new wrangler may move it, as it may D1's file.
 */
const OBJECTS_DIR = "miniflare-R2BucketObject";
const METADATA_FILE = "metadata.sqlite";

/** A row of _mf_objects, as we read it. An object uploaded in parts has no single blob. */
const ObjectRowSchema = z.strictObject({ blob_id: z.string().nullable() });

/** The key's row in one bucket's index, or null when that bucket does not hold it. */
function objectRow(file: string, key: string): z.infer<typeof ObjectRowSchema> | null {
	const index = new DatabaseSync(file, { readOnly: true });
	try {
		const row = index.prepare("SELECT blob_id FROM _mf_objects WHERE key = ?").get(key);
		return row === undefined ? null : ObjectRowSchema.parse(row);
	} finally {
		index.close();
	}
}

/**
 * The object, read from Miniflare's files in `dir`: its blob is looked up in the buckets'
 * indexes, then read. Null when no index holds the key, or nothing was ever stored.
 */
export async function getLocalObject({
	dir,
	bucket,
	key,
}: {
	dir: string;
	bucket: string;
	key: string;
}): Promise<Uint8Array | null> {
	const objects = path.join(dir, OBJECTS_DIR);
	if (!existsSync(objects)) return null;
	const indexes = (await readdir(objects)).filter(
		(name) => name.endsWith(".sqlite") && name !== METADATA_FILE,
	);
	const [row] = indexes.flatMap((name) => objectRow(path.join(objects, name), key) ?? []);
	if (row === undefined) return null;
	if (row.blob_id === null)
		throw new Error(`${key} was uploaded in parts, which the local bucket reader does not read`);
	return new Uint8Array(await readFile(path.join(dir, bucket, "blobs", row.blob_id)));
}

/**
 * Miniflare's ids, in hex: a blob's is 32 random bytes then the time in ms over 8 bytes
 * ("9836…42ac8" + "000001a115681dda"); an object's version, 16 random bytes.
 */
const BLOB_RANDOM_BYTES = 32;
const BLOB_TIME_HEX = 16;
const VERSION_BYTES = 16;

const HEX = 16;

/** The bucket's index, Miniflare's one per bucket; the folder must hold exactly one. */
async function bucketIndex(objects: string): Promise<string> {
	const indexes = existsSync(objects)
		? (await readdir(objects)).filter((name) => name.endsWith(".sqlite") && name !== METADATA_FILE)
		: [];
	const [index, ...others] = indexes;
	if (index === undefined || others.length > 0)
		throw new Error(
			`The local bucket at ${objects} has ${indexes.length} indexes, not one: run \`pnpm web dev\` and upload a file first`,
		);
	return path.join(objects, index);
}

/**
 * Stores the object in Miniflare's files in `dir`, as `pnpm web dev` would: its bytes as a new
 * blob, and its row in the bucket's index, replacing the key's row and blob if it had one.
 * Miniflare names a bucket's index itself, so the index must already exist, as it does once
 * web has stored a file; screening reads a CV first, so it does.
 */
export async function putLocalObject({
	dir,
	bucket,
	key,
	bytes,
	contentType,
}: {
	dir: string;
	bucket: string;
	key: string;
	bytes: Uint8Array;
	contentType: string;
}): Promise<void> {
	const file = await bucketIndex(path.join(dir, OBJECTS_DIR));
	const blobs = path.join(dir, bucket, "blobs");
	const uploaded = Date.now();
	const blobId = `${randomBytes(BLOB_RANDOM_BYTES).toString("hex")}${uploaded.toString(HEX).padStart(BLOB_TIME_HEX, "0")}`;
	await writeFile(path.join(blobs, blobId), bytes);

	const previous = objectRow(file, key);
	const index = new DatabaseSync(file);
	try {
		index
			.prepare(
				`INSERT OR REPLACE INTO _mf_objects
					(key, blob_id, version, size, etag, uploaded, checksums, http_metadata, custom_metadata)
					VALUES (?, ?, ?, ?, ?, ?, '{}', ?, '{}')`,
			)
			.run(
				key,
				blobId,
				randomBytes(VERSION_BYTES).toString("hex"),
				bytes.byteLength,
				createHash("md5").update(bytes).digest("hex"),
				uploaded,
				JSON.stringify({ contentType }),
			);
	} finally {
		index.close();
	}
	if (previous?.blob_id) await rm(path.join(blobs, previous.blob_id), { force: true });
}
