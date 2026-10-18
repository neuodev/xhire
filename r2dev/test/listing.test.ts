import { describe, expect, it } from "vitest";

import { decodeToken, encodeToken, type Listed, page, rollUp } from "@/listing";

/** Objects with these keys, sorted as the bucket lists them. */
function objects(...keys: string[]): Listed[] {
	return keys.map((key) => ({ key, size: 1, etag: "e", uploaded: 0 }));
}

/** The keys of a page's objects. */
const keys = (listed: Listed[]) => listed.map(({ key }) => key);

describe("rollUp", () => {
	it("rolls a key up to the prefix and its rest up to the first delimiter", () => {
		expect(rollUp({ key: "temporal/history/a", prefix: "temporal/", delimiter: "/" })).toBe(
			"temporal/history/",
		);
		expect(rollUp({ key: "a--b--c", prefix: "", delimiter: "--" })).toBe("a--");
	});

	it("keeps a key without a delimiter after its prefix, or with no delimiter asked", () => {
		expect(rollUp({ key: "temporal/file", prefix: "temporal/", delimiter: "/" })).toBeNull();
		expect(rollUp({ key: "temporal/history/a", prefix: "temporal/", delimiter: null })).toBeNull();
	});
});

describe("page", () => {
	const all = objects("a/1", "a/2", "b", "c");

	it("lists common prefixes once, and pages entries with a place to continue", () => {
		const first = page({ objects: all, prefix: "", delimiter: "/", maxKeys: 2, after: null });

		expect(first.prefixes).toEqual(["a/"]);
		expect(keys(first.objects)).toEqual(["b"]);
		expect(first).toMatchObject({ truncated: true, last: "b" });
	});

	it("continues after the last entry, and says when nothing is left", () => {
		const second = page({ objects: all, prefix: "", delimiter: "/", maxKeys: 2, after: "b" });

		expect(second).toEqual({ objects: objects("c"), prefixes: [], truncated: false, last: null });
	});

	it("skips every key under a common prefix it continues after", () => {
		const after = page({ objects: all, prefix: "", delimiter: "/", maxKeys: 10, after: "a/" });

		expect(keys(after.objects)).toEqual(["b", "c"]);
	});

	it("lists every key without a delimiter", () => {
		const flat = page({ objects: all, prefix: "", delimiter: null, maxKeys: 1000, after: null });

		expect(keys(flat.objects)).toEqual(["a/1", "a/2", "b", "c"]);
		expect(flat.prefixes).toEqual([]);
	});

	it("lists nothing, and is not truncated, for no objects", () => {
		expect(page({ objects: [], prefix: "x/", delimiter: "/", maxKeys: 0, after: null })).toEqual({
			objects: [],
			prefixes: [],
			truncated: false,
			last: null,
		});
	});

	it("has no place to continue from a page of 0 entries", () => {
		expect(
			page({ objects: all, prefix: "", delimiter: null, maxKeys: 0, after: null }),
		).toMatchObject({ truncated: true, last: null });
	});
});

describe("encodeToken and decodeToken", () => {
	it("carry any key through a query string and back", () => {
		expect(encodeToken("temporal/history/")).toBe("dGVtcG9yYWwvaGlzdG9yeS8");
		expect(decodeToken(encodeToken("a b/ü&?=+"))).toBe("a b/ü&?=+");
	});
});
