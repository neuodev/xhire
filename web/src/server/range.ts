/**
 * The bytes a request's Range header asks for, as a browser asks a media file for them while it
 * plays and seeks: one span, from a byte to another or to the end. Anything else (no header,
 * several spans, the last N bytes, a span past the end) is null, and the whole file is served.
 *
 *   byteRange("bytes=0-", 1000)      → { offset: 0, length: 1000 }      bytes 0-999
 *   byteRange("bytes=200-499", 1000) → { offset: 200, length: 300 }    bytes 200-499
 *   byteRange("bytes=900-2000", 1000) → { offset: 900, length: 100 }   cut at the end, 900-999
 *   byteRange("bytes=1000-", 1000)   → null                            past the end
 *   byteRange("bytes=-500", 1000)    → null                            the last 500, not asked by players
 */
export function byteRange(
	header: string | null,
	size: number,
): { offset: number; length: number } | null {
	const span = header?.match(/^bytes=(\d+)-(\d*)$/);
	if (span === null || span === undefined) return null;
	const [, from, to] = span;
	const offset = Number(from);
	if (offset >= size) return null;
	const last = to === "" || to === undefined ? size - 1 : Math.min(Number(to), size - 1);
	if (last < offset) return null;
	return { offset, length: last - offset + 1 };
}
