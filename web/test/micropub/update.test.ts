import type { PostText } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { type Change, changedText, changeOf, UpdatePartsSchema } from "@/micropub/update";

/** A Micropub update read into a change, and the change applied (src/micropub/update.ts). */

/** Where xhire-assets serves files. */
const BASES = ["https://assets.xhire.net/"];

/** A language's text, as a post holds it. */
const TEXT: PostText = {
	title: "Hiring",
	description: "How we hire.",
	tags: ["draft", "hiring"],
	image: "blog/a/b.png",
	body: "We hire in a week.",
};

/** A change that changes nothing, to build others on. */
const NOTHING: Change = { replace: {}, addTags: [], removeTags: [], cleared: [] };

/** The parts as read, every part there: { replace: {…} } → { replace, add: {}, delete: [] }. */
function parts(sent: unknown) {
	return UpdatePartsSchema.parse(sent);
}

describe("changeOf", () => {
	it("reads what is replaced, added and deleted whole", () => {
		expect(
			changeOf(
				parts({
					replace: { name: ["Hiring in a week"], "post-status": ["draft"] },
					add: { category: ["ai"] },
					delete: ["photo", "featured", "summary", "syndication"],
				}),
				BASES,
			),
		).toEqual({
			replace: { title: "Hiring in a week", status: "draft" },
			addTags: ["ai"],
			removeTags: [],
			cleared: ["image", "description"],
		});
	});

	it("reads categories deleted one by one", () => {
		expect(changeOf(parts({ delete: { category: ["draft"] } }), BASES)).toEqual({
			...NOTHING,
			removeTags: ["draft"],
		});
	});

	it("changes nothing for an empty update", () => {
		expect(changeOf(parts({}), BASES)).toEqual(NOTHING);
		expect(changeOf(parts({ add: {}, delete: {} }), BASES)).toEqual(NOTHING);
	});

	it.each([
		[
			"a replacement that is wrong",
			{ replace: { content: [{ html: "<p>Hi</p>" }] } },
			"Send content as Markdown text, not HTML.",
		],
		[
			"anything but categories added",
			{ add: { name: ["Another"] } },
			"Only categories can be added to; replace the rest.",
		],
		[
			"a category added that is not text",
			{ add: { category: [3] } },
			"Send each category as text.",
		],
		[
			"anything but categories deleted one by one",
			{ delete: { name: ["Hiring"] } },
			"Only categories can be deleted one by one.",
		],
		[
			"a category deleted that is not text",
			{ delete: { category: [3] } },
			"Send each category as text.",
		],
		[
			"a slug deleted",
			{ delete: ["mp-slug"] },
			"A post always has its mp-slug: replace it instead.",
		],
		[
			"a date deleted",
			{ delete: ["published"] },
			"A post always has its published: replace it instead.",
		],
	])("refuses %s", (_, sent, description) => {
		expect(changeOf(parts(sent), BASES)).toEqual({ error: "invalid_request", description });
	});
});

describe("changedText", () => {
	it("replaces, then adds and takes off categories, each once", () => {
		expect(
			changedText(TEXT, {
				...NOTHING,
				replace: { title: "Hiring in a week" },
				addTags: ["ai", "hiring"],
				removeTags: ["draft"],
			}),
		).toEqual({ ...TEXT, title: "Hiring in a week", tags: ["hiring", "ai"] });
	});

	it("empties every field cleared", () => {
		expect(
			changedText(TEXT, { ...NOTHING, cleared: ["title", "description", "body", "tags", "image"] }),
		).toEqual({ title: "", description: "", body: "", tags: [], image: null });
	});

	it("keeps the text for a change that changes nothing", () => {
		expect(changedText(TEXT, NOTHING)).toEqual(TEXT);
	});
});
