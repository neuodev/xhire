import { describe, expect, it } from "vitest";

import { byteRange } from "@/server/range";

/** A 1,000-byte file, bytes 0 to 999. */
const SIZE = 1000;

describe("byteRange", () => {
	it("serves from a byte to the end, as a player first asks", () => {
		expect(byteRange("bytes=0-", SIZE)).toEqual({ offset: 0, length: 1000 });
		expect(byteRange("bytes=600-", SIZE)).toEqual({ offset: 600, length: 400 });
	});

	it("serves a span, both ends included: 200-499 is 300 bytes", () => {
		expect(byteRange("bytes=200-499", SIZE)).toEqual({ offset: 200, length: 300 });
	});

	it("cuts a span that runs past the end at the last byte: 900-2000 is 900-999", () => {
		expect(byteRange("bytes=900-2000", SIZE)).toEqual({ offset: 900, length: 100 });
	});

	it("serves the whole file for no range, or one it does not serve", () => {
		expect(byteRange(null, SIZE)).toBeNull();
		expect(byteRange("bytes=1000-", SIZE)).toBeNull();
		expect(byteRange("bytes=500-100", SIZE)).toBeNull();
		expect(byteRange("bytes=-500", SIZE)).toBeNull();
		expect(byteRange("bytes=0-99,200-299", SIZE)).toBeNull();
		expect(byteRange("items=0-99", SIZE)).toBeNull();
	});
});
