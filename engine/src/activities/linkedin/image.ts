import { safeAsync } from "@xhire/common";

/** The image types Clef reads. */
const IMAGE_TYPES: ReadonlySet<string> = new Set(["image/jpeg", "image/png", "image/webp"]);

/** The largest image Clef reads: 4 MiB. */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

/** How long fetching the photo may take. */
const TIMEOUT_MS = 10_000;

/**
 * The image at `url` as a data URL, the only way Clef takes one: "data:image/jpeg;base64,…".
 * Null when it cannot be had or is not an image Clef reads: a failed request, another type, or
 * over MAX_IMAGE_BYTES. The photo is then left unjudged, never the screening failed.
 */
export async function dataUrl(url: string): Promise<string | null> {
	const fetched = await safeAsync(async () => {
		const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
		if (!response.ok) return null;
		const type = response.headers.get("content-type")?.split(";").at(0)?.trim();
		if (type === undefined || !IMAGE_TYPES.has(type)) return null;
		const bytes = await response.arrayBuffer();
		if (bytes.byteLength > MAX_IMAGE_BYTES) return null;
		return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
	});
	if (fetched.errored()) return null;
	return fetched.unwrap();
}
