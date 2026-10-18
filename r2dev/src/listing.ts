/**
 * One page of S3's ListObjectsV2, worked out from the bucket's keys under a prefix. Two things
 * make it more than a slice of the keys:
 *
 * - A delimiter rolls keys up: with prefix "temporal/" and delimiter "/", the keys
 *   "temporal/history/a" and "temporal/history/b" are listed once, as the common prefix
 *   "temporal/history/", the way a folder lists its subfolders. Temporal's history archiver
 *   lists a run's versions this way.
 * - Pages: at most `maxKeys` entries (objects and common prefixes together), and a token to
 *   continue after the last one. Temporal's visibility archiver pages through its records.
 *
 *   keys: a/1, a/2, b, c       prefix ""   delimiter "/"   maxKeys 2
 *   page 1: prefixes [a/], objects [b]      truncated, continues after "b"
 *   page 2: objects [c]                     not truncated
 */

/**
 * A continuation token: the last entry of a page, in base64url, so a key with any character
 * travels safely in a query string. S3 calls it opaque; clients send it back as it is.
 *   encodeToken("temporal/history/") → "dGVtcG9yYWwvaGlzdG9yeS8"
 *   decodeToken("dGVtcG9yYWwvaGlzdG9yeS8") → "temporal/history/"
 */
export function encodeToken(last: string): string {
	return Buffer.from(last, "utf8").toString("base64url");
}

/** The entry a continuation token continues after; see encodeToken. */
export function decodeToken(token: string): string {
	return Buffer.from(token, "base64url").toString("utf8");
}

/** An object, as a listing shows it: its key, size, ETag, and when it was stored, in ms. */
export type Listed = { key: string; size: number; etag: string; uploaded: number };

/** One page of a listing. */
export type Page = {
	objects: Listed[];
	/** The common prefixes keys rolled up into, each ending with the delimiter. */
	prefixes: string[];
	/** Whether entries are left after this page. */
	truncated: boolean;
	/** The page's last entry, which the next page starts after; null when none is left. */
	last: string | null;
};

/** An entry of a listing: an object, or a common prefix (with no object) that keys rolled up into. */
type Entry = { name: string; object: Listed | null };

/**
 * The common prefix a key rolls up into, or null when it stays a key of its own: the prefix,
 * then the key's rest up to and with the first delimiter.
 *   rollUp({ key: "temporal/history/a", prefix: "temporal/", delimiter: "/" }) → "temporal/history/"
 *   rollUp({ key: "temporal/file",      prefix: "temporal/", delimiter: "/" }) → null (no "/" after it)
 *   rollUp({ key: "temporal/history/a", prefix: "temporal/", delimiter: null }) → null
 */
export function rollUp({
	key,
	prefix,
	delimiter,
}: {
	key: string;
	prefix: string;
	delimiter: string | null;
}): string | null {
	if (delimiter === null) return null;
	const rest = key.slice(prefix.length);
	const at = rest.indexOf(delimiter);
	if (at === -1) return null;
	return prefix + rest.slice(0, at + delimiter.length);
}

/**
 * One page of the listing of `objects`, every object under `prefix`, sorted by key as S3 sorts
 * them. Keys that roll up into the same common prefix are next to each other in that order, so
 * each prefix is one run of keys, listed once. Entries up to `after` (a continuation token or
 * StartAfter) are skipped: continuing after "a/" skips every key under it.
 *
 *   objects a/1, a/2, b, c; prefix "", delimiter "/", maxKeys 2, after null
 *     → { prefixes: ["a/"], objects: [b], truncated: true, last: "b" }
 *   the same, after "b"
 *     → { prefixes: [], objects: [c], truncated: false, last: null }
 *   objects a/1, a/2; delimiter null, maxKeys 1000, after null
 *     → { prefixes: [], objects: [a/1, a/2], truncated: false, last: null }
 */
export function page({
	objects,
	prefix,
	delimiter,
	maxKeys,
	after,
}: {
	objects: Listed[];
	prefix: string;
	delimiter: string | null;
	maxKeys: number;
	after: string | null;
}): Page {
	const entries: Entry[] = objects.map((object) => {
		const rolled = rollUp({ key: object.key, prefix, delimiter });
		if (rolled === null) return { name: object.key, object };
		return { name: rolled, object: null };
	});
	// Keeps the first entry of each run of the same name: a common prefix once, however many keys.
	const distinct = entries.filter(
		(entry, at) => at === 0 || entries.at(at - 1)?.name !== entry.name,
	);
	const left = distinct.filter(({ name }) => after === null || name > after);
	const shown = left.slice(0, maxKeys);
	const truncated = left.length > shown.length;
	const last = shown.at(-1);
	return {
		objects: shown.flatMap(({ object }) => (object === null ? [] : [object])),
		prefixes: shown.flatMap(({ name, object }) => (object === null ? [name] : [])),
		truncated,
		last: truncated && last !== undefined ? last.name : null,
	};
}
