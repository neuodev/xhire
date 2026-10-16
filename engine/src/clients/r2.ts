import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { safe } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * R2, the bucket web keeps its files in, read from outside Workers. In production over
 * Cloudflare's REST API, with the token the engine reaches D1 with; in development from the
 * files `pnpm web dev` keeps its local bucket in, so the engine reads the CVs uploaded there.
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
	const object = key.split("/").map(encodeURIComponent).join("/");
	const response = await fetch(
		`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${bucket}/objects/${object}`,
		{
			headers: { authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(REQUEST_LIMIT_MS),
		},
	);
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
