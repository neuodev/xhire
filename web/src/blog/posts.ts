/**
 * How a published post reaches its reader: which of its languages they read, whether it is
 * public yet, and where its images are. Used on the server and in the browser alike.
 */
import { LOCALES, type Locale } from "@xhire/common";

import { isDev } from "@/env";

/** The public xhire-assets bucket's address, where every image a post shows is served from. */
export const ASSETS_ORIGIN = "https://assets.xhire.net";

/**
 * Where xhire-assets is read under `next dev`: its local copy, which uploads in development
 * write to, served by app/dev/assets.
 */
export const DEV_ASSETS_PATH = "/dev/assets";

/**
 * A file's address in xhire-assets, from its key; under `next dev`, its local copy's.
 *   "blog/3f9a…/8c2e….png" → "https://assets.xhire.net/blog/3f9a…/8c2e….png"
 *                             "/dev/assets/blog/3f9a…/8c2e….png" (next dev)
 */
export function assetUrl(key: string): string {
	if (isDev()) return `${DEV_ASSETS_PATH}/${key}`;
	return `${ASSETS_ORIGIN}/${key}`;
}

/**
 * The text a reader reads a post in: theirs, or else another language the post has. Null for a
 * post with no text at all.
 *   ({ ar, en }, "en") → { locale: "en", text: en };  ({ ar }, "en") → { locale: "ar", text: ar }
 */
export function inLanguage<T>(
	texts: Partial<Record<Locale, T>>,
	locale: Locale,
): { locale: Locale; text: T } | null {
	const order = [locale, ...LOCALES.filter((other) => other !== locale)];
	for (const candidate of order) {
		const text = texts[candidate];
		if (text !== undefined) return { locale: candidate, text };
	}
	return null;
}

/**
 * Whether a published post is public at `now` (ms since the epoch), rather than still scheduled.
 *   { publishAt: now } → true;  { publishAt: now + 1 } → false
 */
export function isPublic(post: { publishAt: number }, now: number): boolean {
	return post.publishAt <= now;
}
