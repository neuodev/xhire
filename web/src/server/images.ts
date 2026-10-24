import "server-only";

import { publicBucket } from "@/server/bucket";

/**
 * Storing the blog's images in xhire-assets, as the editor uploads them (server/posts.ts) and
 * Micropub's media endpoint does (app/micropub/media): each under a key used once, so it is cached
 * for good.
 */

/**
 * How long a browser or Cloudflare keeps an uploaded image, in seconds: a year, the most HTTP
 * caches honour. An image's key is new for every upload, so what is at an address never changes.
 *   365 × 24 × 60 × 60 = 31,536,000 s
 */
const IMAGE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

/**
 * Puts the image in xhire-assets at `key`: served as its type, cached for good (its key is never
 * reused), and named as it was uploaded, for the editor's library to find it by.
 *   { key: "blog/3f9a…/8c2e….png", image: team photo.png } → Content-Type image/png,
 *   Cache-Control "public, max-age=31536000, immutable", name "team%20photo.png"
 */
export async function storeImage({ key, image }: { key: string; image: File }): Promise<void> {
	await publicBucket().put(key, await image.arrayBuffer(), {
		httpMetadata: {
			contentType: image.type,
			cacheControl: `public, max-age=${IMAGE_MAX_AGE_SECONDS}, immutable`,
		},
		/**
		 * Its name, percent-encoded, as R2 keeps metadata as headers, which take ASCII only (an
		 * Arabic file name); the library decodes it.
		 *   "team photo.png" → "team%20photo.png"
		 */
		customMetadata: { name: encodeURIComponent(image.name) },
	});
}
