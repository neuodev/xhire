import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import r2IncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/r2-incremental-cache";
import d1NextTagCache from "@opennextjs/cloudflare/overrides/tag-cache/d1-next-tag-cache";

/**
 * Where Next's cache lives on Cloudflare (wrangler.jsonc's bindings):
 *   - incrementalCache: what unstable_cache keeps (the blog's posts, parsed), in R2, in a bucket
 *     of its own, xhire-cache;
 *   - tagCache: when each cache tag was revalidated, in D1, in a database of its own,
 *     xhire-cache, so a server action's updateTag
 *     ("blog" once a post is published) reaches every Worker at once.
 * No queue: it revalidates stale pages in the background, and every page here renders on
 * request, as the root layout reads the visitor's cookies.
 */
export default defineCloudflareConfig({
	incrementalCache: r2IncrementalCache,
	tagCache: d1NextTagCache,
});
