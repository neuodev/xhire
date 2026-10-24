/**
 * The addresses Micropub names posts by: a post's on the blog, which a create answers with and an
 * update or delete names it by, and the ones xhire-assets serves its images at.
 *
 *   postUrl("https://xhire.net", "hiring")                     → "https://xhire.net/blog/hiring"
 *   slugAt("https://xhire.net/blog/hiring", "https://xhire.net") → "hiring"
 */
import { route } from "@xhire/common";
import { PostSlugSchema } from "@xhire/db/schemas";
import { z } from "zod";

import { ASSETS_ORIGIN, DEV_ASSETS_PATH } from "@/blog/posts";
import type { AssetBases } from "@/micropub/entry";

/** A post's address on the blog: ("https://xhire.net", "hiring") → "https://xhire.net/blog/hiring". */
export function postUrl(origin: string, slug: string): string {
	return route("blogPost", { slug }, { origin });
}

/** A post's path: /blog/<slug>, with a trailing slash or not. */
const POST_PATH = /^\/blog\/([^/]+)\/?$/u;

/**
 * The slug of the post at an address on this origin; null for an address anywhere else, or not a
 * post's. Its query and fragment are ignored.
 *   ("https://xhire.net/blog/hiring/?ref=x", "https://xhire.net") → "hiring"
 *   ("https://example.com/blog/hiring", "https://xhire.net")      → null
 *   ("https://xhire.net/r/jobs", "https://xhire.net")             → null
 */
export function slugAt(url: string, origin: string): string | null {
	/** The address, parsed; not one at all → null. */
	const parsed = z
		.url()
		.transform((text) => new URL(text))
		.safeParse(url);
	if (!parsed.success || parsed.data.origin !== new URL(origin).origin) return null;

	/** Its slug, from a post's path: "/blog/hiring/" → "hiring". */
	const slug = PostSlugSchema.safeParse(parsed.data.pathname.match(POST_PATH)?.at(1));
	if (!slug.success) return null;
	return slug.data;
}

/**
 * Where xhire-assets' files are served from, each followed by a key: the bucket's own address,
 * and the app's copy under `next dev`, so an image uploaded either way is taken.
 *   "http://localhost:3000" → ["https://assets.xhire.net/", "http://localhost:3000/dev/assets/"]
 */
export function assetBases(origin: string): AssetBases {
	return [`${ASSETS_ORIGIN}/`, `${new URL(origin).origin}${DEV_ASSETS_PATH}/`];
}
