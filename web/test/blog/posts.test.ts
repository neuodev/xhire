import { afterEach, describe, expect, it, vi } from "vitest";

import { assetUrl, inLanguage, isPublic } from "@/blog/posts";

describe("assetUrl", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("is the file's address in xhire-assets in production", () => {
		vi.stubEnv("NODE_ENV", "production");

		expect(assetUrl("blog/a/b.png")).toBe("https://assets.xhire.net/blog/a/b.png");
	});

	it("is its local copy's in development", () => {
		expect(assetUrl("blog/a/b.png")).toBe("/dev/assets/blog/a/b.png");
	});
});

describe("inLanguage", () => {
	it("reads the post in the reader's language, or else in the other it has", () => {
		const texts = { ar: "Arabic", en: "English" };

		expect(inLanguage(texts, "en")).toEqual({ locale: "en", text: "English" });
		expect(inLanguage(texts, "ar")).toEqual({ locale: "ar", text: "Arabic" });
		expect(inLanguage({ ar: "Arabic" }, "en")).toEqual({ locale: "ar", text: "Arabic" });
		expect(inLanguage({ en: "English" }, "ar")).toEqual({ locale: "en", text: "English" });
	});

	it("finds nothing in a post with no text", () => {
		expect(inLanguage({}, "ar")).toBeNull();
	});
});

describe("isPublic", () => {
	it("is whether the post's time has come", () => {
		const now = Date.now();

		expect(isPublic({ publishAt: now }, now)).toBe(true);
		expect(isPublic({ publishAt: now - 1 }, now)).toBe(true);
		expect(isPublic({ publishAt: now + 1 }, now)).toBe(false);
	});
});
