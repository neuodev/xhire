import { MAX_SLUG_LENGTH, POST_SLUG } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { slugOf } from "@/blog/slug";

describe("slugOf", () => {
	it("joins a title's words, lower case, with hyphens", () => {
		expect(slugOf("How we hire in a week")).toBe("how-we-hire-in-a-week");
		expect(slugOf("  Café: 2026's best hires!  ")).toBe("cafe-2026-s-best-hires");
	});

	it("suggests nothing for a title with no Latin letters or digits", () => {
		expect(slugOf("التوظيف")).toBe("");
		expect(slugOf("")).toBe("");
	});

	it("stops at the last whole word within the longest slug", () => {
		const slug = slugOf(Array.from({ length: 40 }, () => "hiring").join(" "));

		expect(slug.length).toBeLessThanOrEqual(MAX_SLUG_LENGTH);
		expect(slug.endsWith("hiring")).toBe(true);
		expect(POST_SLUG.test(slug)).toBe(true);
	});
});
