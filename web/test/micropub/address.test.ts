import { describe, expect, it } from "vitest";

import { assetBases, postUrl, slugAt } from "@/micropub/address";

/** The addresses Micropub names posts and images by (src/micropub/address.ts). */

/** This app's origin. */
const ORIGIN = "https://xhire.net";

describe("postUrl", () => {
	it("gives a post's address on the blog", () => {
		expect(postUrl(ORIGIN, "hiring")).toBe("https://xhire.net/blog/hiring");
	});
});

describe("slugAt", () => {
	it("reads the slug of a post's address, its query and trailing slash ignored", () => {
		expect(slugAt("https://xhire.net/blog/hiring", ORIGIN)).toBe("hiring");
		expect(slugAt("https://xhire.net/blog/hiring/?ref=x#top", `${ORIGIN}/`)).toBe("hiring");
	});

	it("gives null for an address elsewhere, or not a post's", () => {
		expect(slugAt("https://example.com/blog/hiring", ORIGIN)).toBeNull();
		expect(slugAt("https://xhire.net/r/jobs", ORIGIN)).toBeNull();
		expect(slugAt("https://xhire.net/blog/Hiring", ORIGIN)).toBeNull();
		expect(slugAt("not an address", ORIGIN)).toBeNull();
	});
});

describe("assetBases", () => {
	it("gives the bucket's address and the app's copy of it under next dev", () => {
		expect(assetBases("http://localhost:3000/")).toEqual([
			"https://assets.xhire.net/",
			"http://localhost:3000/dev/assets/",
		]);
	});
});
