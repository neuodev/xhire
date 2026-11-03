import { type Locale, newRevisionId } from "@xhire/common";
import type { PostText } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { sourceOf } from "@/micropub/source";

/** A post's source, as q=source gives it (src/micropub/source.ts). */

/** A language's text, as a post holds it. */
const TEXT: PostText = {
	title: "Hiring",
	description: "How we hire.",
	tags: ["hiring"],
	image: "blog/a/b.png",
	body: "We hire in a week.",
};

/** The language every source here is in. */
const LOCALE: Locale = "en";

/** What every source here is given besides the post. */
const SHARED = {
	locale: LOCALE,
	text: TEXT,
	url: "https://xhire.net/blog/hiring",
	assetUrl: (key: string) => `https://assets.xhire.net/${key}`,
};

describe("sourceOf", () => {
	it("gives a published post's every property", () => {
		const post = { slug: "hiring", revisionId: newRevisionId(), publishAt: 1793602800000 };
		expect(sourceOf({ ...SHARED, post }, [])).toEqual({
			type: ["h-entry"],
			lang: "en",
			properties: {
				name: ["Hiring"],
				summary: ["How we hire."],
				content: ["We hire in a week."],
				category: ["hiring"],
				featured: ["https://assets.xhire.net/blog/a/b.png"],
				"mp-slug": ["hiring"],
				"post-status": ["published"],
				published: ["2026-11-02T07:00:00.000Z"],
				url: ["https://xhire.net/blog/hiring"],
			},
		});
	});

	it("gives a draft with no image, no date and no image address", () => {
		const post = { slug: "hiring", revisionId: null, publishAt: null };
		const source = sourceOf({ ...SHARED, text: { ...TEXT, image: null }, post }, []);
		expect(source.properties).toMatchObject({
			featured: [],
			"post-status": ["draft"],
			published: [],
		});
	});

	it("gives only the properties asked for", () => {
		const post = { slug: "hiring", revisionId: null, publishAt: null };
		expect(sourceOf({ ...SHARED, post }, ["name", "category", "unknown"])).toEqual({
			properties: { name: ["Hiring"], category: ["hiring"] },
		});
	});
});
