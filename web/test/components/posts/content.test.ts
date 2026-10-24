// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";

import { parse } from "@/blog/parse";
import { contentExtensions, mdxOf } from "@/components/posts/content";

/** The MDX an editor holding `markdown` writes back. */
function roundTrip(markdown: string): string {
	const editor = new Editor({
		extensions: contentExtensions({ placeholder: "" }),
		content: markdown,
		contentType: "markdown",
	});
	const written = mdxOf(editor);
	editor.destroy();
	return written;
}

describe("contentExtensions", () => {
	it("keeps headings, marks, lists, quotes and rules as they are written", () => {
		const markdown = [
			"## Why a week",
			"We **hire** in a *week*, with `code` and [a link](https://xhire.net).",
			"- One\n- Two",
			"1. First\n2. Second",
			"> Said.",
			"---",
		].join("\n\n");

		expect(roundTrip(markdown).trim()).toBe(markdown);
	});

	it("keeps an image a block of its own, with its caption", () => {
		const markdown =
			'Intro.\n\n![Our team](https://assets.xhire.net/blog/a/b.png "Our team")\n\nNext.';

		expect(roundTrip(markdown).trim()).toBe(markdown);
	});

	it("keeps a Callout, its tone and its paragraphs, on one line or over lines", () => {
		const warning = '<Callout tone="warning">\n\nMind the **gap**.\n\nTwice.\n\n</Callout>';

		expect(roundTrip(`Intro.\n\n${warning}\n\nNext.`).trim()).toBe(`Intro.\n\n${warning}\n\nNext.`);
		expect(roundTrip("<Callout>A note.</Callout>").trim()).toBe(
			'<Callout tone="note">\n\nA note.\n\n</Callout>',
		);
	});

	it("keeps a table", () => {
		const markdown = "| Day | What |\n| --- | --- |\n| 1 | Post |";

		expect(parse(roundTrip(markdown)).problems).toEqual([]);
		expect(roundTrip(markdown)).toContain("| 1");
	});

	it("escapes what MDX would run, outside code, so it reads as typed", () => {
		const written = roundTrip("We hire in a \\{week\\} and \\<span\\>, `{code}`.");

		expect(written.trim()).toBe("We hire in a \\{week\\} and &lt;span&gt;, `{code}`.");
		expect(parse(written).problems).toEqual([]);
		expect(roundTrip(written)).toBe(written);
	});

	it("writes MDX the post's parse reads without problems", () => {
		const markdown =
			'## A\n\n![a](/a.png)\n\n<Callout tone="note">\n\nB.\n\n</Callout>\n\n```\nconst a = {};\n```';

		expect(parse(roundTrip(markdown)).problems).toEqual([]);
	});
});
