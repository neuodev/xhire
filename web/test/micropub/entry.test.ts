import type { PostText } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import {
	assetKeyOf,
	entryOf,
	languageOf,
	slugFor,
	statusOf,
	textProblem,
	whenOf,
	withEntry,
} from "@/micropub/entry";

/** An h-entry's properties read into a post's fields (src/micropub/entry.ts). */

/** Where xhire-assets serves files, in production and under next dev. */
const ASSETS = "https://assets.xhire.net/";
const DEV_ASSETS = "http://localhost:3000/dev/assets/";
const BASES = [ASSETS, DEV_ASSETS];

/** An image's key in xhire-assets, and its address there. */
const KEY = "blog/3f9a/8c2e.png";
const IMAGE = `${ASSETS}${KEY}`;

/** A language's text, as a post holds it. */
const TEXT: PostText = {
	title: "Hiring",
	description: "How we hire.",
	tags: ["hiring"],
	image: KEY,
	body: "We hire in a week.",
};

describe("entryOf", () => {
	it("reads every property it knows", () => {
		expect(
			entryOf(
				{
					name: ["Hiring in a week"],
					summary: ["How we hire."],
					content: ["We hire **in a week**."],
					category: ["hiring", "ai", "hiring"],
					featured: [IMAGE],
					"mp-slug": ["hiring-in-a-week"],
					"post-status": ["draft"],
					published: ["2026-11-02T09:00:00+02:00"],
					syndication: ["https://example.com"],
				},
				BASES,
			),
		).toEqual({
			title: "Hiring in a week",
			description: "How we hire.",
			body: "We hire **in a week**.",
			tags: ["hiring", "ai"],
			image: KEY,
			slug: "hiring-in-a-week",
			status: "draft",
			published: 1793602800000,
		});
	});

	it("leaves out what is not sent", () => {
		expect(entryOf({}, BASES)).toEqual({});
	});

	it("takes content and a photo as objects holding their value", () => {
		expect(
			entryOf(
				{
					content: [{ value: "We hire." }],
					photo: [{ value: "http://localhost:3000/dev/assets/blog/a/b.jpg", alt: "Team" }],
				},
				BASES,
			),
		).toEqual({ body: "We hire.", image: "blog/a/b.jpg" });
	});

	it("takes the featured image over a photo", () => {
		const entry = entryOf({ featured: [IMAGE], photo: [`${ASSETS}blog/x/y.png`] }, BASES);
		expect(entry).toMatchObject({ image: KEY });
	});

	it.each([
		["a name that is not text", { name: [3] }, "Send name as text."],
		["a summary that is not text", { summary: [{}] }, "Send summary as text."],
		[
			"HTML content",
			{ content: [{ html: "<p>Hi</p>" }] },
			"Send content as Markdown text, not HTML.",
		],
		[
			"a category that is not text",
			{ category: [{ type: ["h-card"] }] },
			"Send each category as text.",
		],
		[
			"an image elsewhere",
			{ photo: ["https://example.com/a.png"] },
			"Upload the image to the media endpoint first, and send the address it gives.",
		],
		[
			"an image that is no address",
			{ featured: [3] },
			"Upload the image to the media endpoint first, and send the address it gives.",
		],
		[
			"a slug in capitals",
			{ "mp-slug": ["Hiring In A Week"] },
			"Send mp-slug in lower case letters, digits and single hyphens: hiring-in-a-week.",
		],
		["another status", { "post-status": ["private"] }, "Send post-status as draft or published."],
		[
			"a date without its offset",
			{ published: ["2026-11-02T09:00:00"] },
			"Send published as an ISO 8601 date and time with its offset: 2026-11-02T09:00:00+02:00.",
		],
		[
			"no date",
			{ published: ["next week"] },
			"Send published as an ISO 8601 date and time with its offset: 2026-11-02T09:00:00+02:00.",
		],
	])("refuses %s", (_, properties, description) => {
		expect(entryOf(properties, BASES)).toEqual({ error: "invalid_request", description });
	});
});

describe("assetKeyOf", () => {
	it("gives a post image's key from its address in xhire-assets", () => {
		expect(assetKeyOf(IMAGE, BASES)).toBe(KEY);
		expect(assetKeyOf(`${DEV_ASSETS}${KEY}`, BASES)).toBe(KEY);
	});

	it("gives null for an address elsewhere, or a file that is no post's image", () => {
		expect(assetKeyOf("https://example.com/blog/a/b.png", BASES)).toBeNull();
		expect(assetKeyOf("https://assets.xhire.net/brand/logo.svg", BASES)).toBeNull();
	});
});

describe("languageOf", () => {
	it("is Arabic when the name or content holds Arabic letters, else English", () => {
		const arabic = String.fromCodePoint(0x0645, 0x0631, 0x062d, 0x0628, 0x0627);
		expect(languageOf({ title: arabic })).toBe("ar");
		expect(languageOf({ body: `Hello ${arabic}` })).toBe("ar");
		expect(languageOf({ title: "Hiring in a week" })).toBe("en");
		expect(languageOf({})).toBe("en");
	});
});

describe("slugFor", () => {
	it("takes mp-slug, else makes one from the name", () => {
		expect(slugFor({ slug: "hiring", title: "Something else" })).toBe("hiring");
		expect(slugFor({ title: "Hiring in a week" })).toBe("hiring-in-a-week");
	});

	it("gives null with no name, or one with no Latin letters", () => {
		expect(slugFor({})).toBeNull();
		expect(
			slugFor({ title: String.fromCodePoint(0x0645, 0x0631, 0x062d, 0x0628, 0x0627) }),
		).toBeNull();
	});
});

describe("statusOf and whenOf", () => {
	it("publish an entry that does not say otherwise, when it first went public", () => {
		expect(statusOf({})).toBe("published");
		expect(statusOf({ status: "draft" })).toBe("draft");
		expect(whenOf({})).toBe("keep");
		expect(whenOf({ published: 1793602800000 })).toBe(1793602800000);
	});
});

describe("withEntry", () => {
	it("changes what the entry says, and keeps the rest", () => {
		expect(withEntry(TEXT, { title: "Hiring in a week", tags: [] })).toEqual({
			...TEXT,
			title: "Hiring in a week",
			tags: [],
		});
		expect(withEntry(TEXT, {})).toEqual(TEXT);
		expect(
			withEntry({ ...TEXT, image: null }, { image: KEY, body: "New", description: "D" }),
		).toEqual({
			...TEXT,
			image: KEY,
			body: "New",
			description: "D",
		});
	});
});

describe("textProblem", () => {
	it("finds nothing in a text a post can hold", () => {
		expect(textProblem(TEXT)).toBeNull();
	});

	it("refuses a text past what a post takes", () => {
		expect(textProblem({ ...TEXT, title: "x".repeat(201) })).toMatchObject({
			error: "invalid_request",
		});
		expect(textProblem({ ...TEXT, tags: ["a", "b", "c", "d", "e", "f"] })?.description).toBe(
			"A post takes a name of up to 200 characters, a summary of up to 500, and up to 5 categories of up to 40 each.",
		);
	});
});
