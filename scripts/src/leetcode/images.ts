/**
 * Downloads the images a question shows into its folder in tmp/leetcode/raw, each named by a hash of
 * its URL. Shared by scrape, whose questions come from LeetCode, and premium, whose come from
 * GitHub; each says where its relative links point.
 */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { safe } from "@xhire/common";
import { fromEntries, invert, map } from "remeda";

import { FETCHED, IMAGE_TYPE_BY_EXTENSION } from "@/leetcode/copy";
import { retry } from "@/lib/retry";

/** How long downloading an image may take, in ms. */
const IMAGE_TIMEOUT_MS = 30_000;

/** The lowest HTTP status of a server error, which may pass on a retry. */
const SERVER_ERROR = 500;

/** How many hex characters of its URL's SHA-256 name an image: `3f9a1c2e.png`. */
const HASH_LENGTH = 8;

/** The extension we keep each image type under: image/png → png. */
const EXTENSION_BY_IMAGE_TYPE = invert(IMAGE_TYPE_BY_EXTENSION);

/** An image, downloaded: the file it is saved as, and its content. */
type Image = {
	/** Its file's name, a hash of its URL and its extension: 3f9a1c2e.png. */
	name: string;
	/** What it holds. */
	bytes: Uint8Array;
};

/**
 * The extension we keep an image of this content type under; undefined for any other type:
 *   "image/png; charset=binary" → "png";  "text/html" → undefined;  no content type → undefined
 */
function findExtension(contentType: string | null): string | undefined {
	const type = contentType?.split(";").at(0)?.trim();
	if (type === undefined) return undefined;
	return EXTENSION_BY_IMAGE_TYPE[type];
}

/**
 * The image at the URL; null when it is gone, or of a type we do not keep. Throws when trying
 * again may help: no answer, or a server error.
 *   https://assets.leetcode.com/uploads/a.png, answered 200 as image/png → { name: "3f9a1c2e.png", bytes }
 *   answered 404, or 200 as text/html → null;  answered 503 → throws
 */
async function fetchImage(url: URL): Promise<Image | null> {
	const response = await fetch(url, { signal: AbortSignal.timeout(IMAGE_TIMEOUT_MS) });
	if (response.status >= SERVER_ERROR) throw new Error(`${url} answered HTTP ${response.status}`);
	const extension = findExtension(response.headers.get("content-type"));
	if (!response.ok || extension === undefined) return null;
	const hash = createHash("sha256").update(url.href).digest("hex").slice(0, HASH_LENGTH);
	return { name: `${hash}.${extension}`, bytes: new Uint8Array(await response.arrayBuffer()) };
}

/**
 * Downloads the image at the URL into the question's folder, trying again as lib/retry.ts says.
 * Returns the file's name, or null when it points nowhere or cannot be downloaded.
 */
async function downloadImage({
	slug,
	url,
}: {
	slug: string;
	url: URL | null;
}): Promise<string | null> {
	if (url === null) return null;
	const fetched = await safe(retry(() => fetchImage(url)));
	const image = fetched.succeeded() ? fetched.unwrap() : null;
	if (image === null) return null;
	await writeFile(path.join(FETCHED, slug, image.name), image.bytes);
	return image.name;
}

/**
 * Downloads the image each link shows into the question's folder, `resolve` saying where the
 * link points (null for nowhere). Returns each link's file, null for one not downloaded, as
 * images.json holds them: `{ "../Figures/1/a.png": "3f9a1c2e.png" }`.
 */
export async function downloadImages({
	slug,
	links,
	resolve,
}: {
	slug: string;
	links: string[];
	resolve: (link: string) => URL | null;
}): Promise<Record<string, string | null>> {
	/** Each link with its file, a warning for each not downloaded. */
	const files = await Promise.all(
		map(links, async (link): Promise<[string, string | null]> => {
			const name = await downloadImage({ slug, url: resolve(link) });
			if (name === null) console.warn(`${slug}: image ${link} not downloaded`);
			return [link, name];
		}),
	);
	return fromEntries(files);
}
