import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";

/** The most keys R2 deletes in one call. */
const R2_DELETE_LIMIT = 1000;

/** Our R2 bucket (wrangler.jsonc's BUCKET), from the request's context, in dev and in production. */
export function bucket(): R2Bucket {
	return getCloudflareContext().env.BUCKET;
}

/**
 * Every object in our bucket under the prefix, reading on while R2 says its page was cut short
 * (it returns at most 1,000 a call).
 */
export async function listAll(prefix: string, cursor?: string): Promise<R2Object[]> {
	const page = await bucket().list({ prefix, cursor });
	if (!page.truncated) return page.objects;
	return [...page.objects, ...(await listAll(prefix, page.cursor))];
}

/**
 * Our public bucket, xhire-assets (wrangler.jsonc's PUBLIC_BUCKET): what it holds, anyone reads
 * at https://assets.xhire.net. Its local copy under `next dev`.
 */
export function publicBucket(): R2Bucket {
	return getCloudflareContext().env.PUBLIC_BUCKET;
}

/**
 * Deletes every object in our bucket under the prefixes: development's rewinds, and a test call
 * deleted (server/playground.ts), its folder playground/calls/<id>, which no other call's matches as
 * every id is a whole UUID of the same length.
 */
export async function deleteAll(prefixes: string[]): Promise<void> {
	const found = await Promise.all(prefixes.map((prefix) => listAll(prefix)));
	const keys = found.flat().map(({ key }) => key);
	/**
	 * The keys, as many a call as R2 takes:
	 *   2,500 keys → ⌈2,500 / 1,000⌉ = 3 calls, of 1,000, 1,000 and 500
	 */
	const calls = Array.from({ length: Math.ceil(keys.length / R2_DELETE_LIMIT) }, (_, call) =>
		keys.slice(call * R2_DELETE_LIMIT, (call + 1) * R2_DELETE_LIMIT),
	);
	await Promise.all(calls.map((batch) => bucket().delete(batch)));
}
