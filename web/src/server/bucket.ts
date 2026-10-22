import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Our R2 bucket (wrangler.jsonc's BUCKET), from the request's context, in dev and in production. */
export function bucket(): R2Bucket {
	return getCloudflareContext().env.BUCKET;
}

/**
 * Our public bucket, xhire-assets (wrangler.jsonc's PUBLIC_BUCKET): what it holds, anyone reads
 * at https://assets.xhire.net. Its local copy under `next dev`.
 */
export function publicBucket(): R2Bucket {
	return getCloudflareContext().env.PUBLIC_BUCKET;
}

/** Where the curated assessments' files are read from (wrangler.jsonc's LIBRARY). */
export function library(): R2Bucket {
	return getCloudflareContext().env.LIBRARY;
}
