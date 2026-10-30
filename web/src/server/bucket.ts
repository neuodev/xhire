import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";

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
