import type { PostText } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { isReady, postProblems, publishProblems } from "@/blog/publish";

/** A text that can be published. */
const READY: PostText = {
	title: "How we hire in a week",
	description: "",
	tags: [],
	image: "blog/a/b.png",
	body: "## Why\n\nWe hire.",
};

describe("publishProblems", () => {
	it("finds nothing in a text with every field and clean MDX", () => {
		expect(publishProblems(READY)).toEqual({ missing: [], mdx: [] });
	});

	it("finds the fields a text lacks, beyond spaces", () => {
		expect(publishProblems({ ...READY, title: " ", image: null, body: "\n" }).missing).toEqual([
			"title",
			"image",
			"body",
		]);
	});

	it("finds the problems in its MDX", () => {
		expect(publishProblems({ ...READY, body: "Hi {name}" }).mdx).toEqual([
			{ kind: "expression", line: 1, column: 4, detail: "name" },
		]);
	});
});

describe("postProblems", () => {
	it("lists each language with something in the way, and leaves the rest out", () => {
		const problems = postProblems({ ar: READY, en: { ...READY, image: null } });

		expect(problems).toEqual({ en: { missing: ["image"], mdx: [] } });
		expect(isReady(problems)).toBe(false);
		expect(isReady(postProblems({ ar: READY }))).toBe(true);
	});
});
