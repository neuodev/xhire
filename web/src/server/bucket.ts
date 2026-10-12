import "server-only";

import { getCloudflareContext } from "@opennextjs/cloudflare";

/** Our R2 bucket (wrangler.jsonc's BUCKET), from the request's context, in dev and in production. */
export function bucket(): R2Bucket {
	return getCloudflareContext().env.BUCKET;
}
