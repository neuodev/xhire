import type { Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { describe, expect, it } from "vitest";

import { parse, WORDS_PER_MINUTE } from "@/blog/parse";

/** The post's HTML, for a source that must parse. */
function html(source: string): string {
	return toHtml(treeOf(source));
}

/** The post's tree, for a source that must parse. */
function treeOf(source: string): Root {
	const { post } = parse(source);
	if (post === null) throw new Error("the source should parse");
	return post.tree;
}

describe("parse", () => {
	it("reads Markdown, with GitHub's tables, into HTML", () => {
		const table = "| Role | City |\n| - | - |\n| Engineer | Cairo |";

		expect(parse(table).problems).toEqual([]);
		expect(html("We **hire**.")).toBe("<p>We <strong>hire</strong>.</p>");
		expect(html(table)).toContain("<td>Cairo</td>");
	});

	it("keeps no source positions in the tree", () => {
		expect(JSON.stringify(treeOf("## Why\n\nWe **hire**."))).not.toContain("position");
	});

	it("gives each heading an id, and the table of contents its sections", () => {
		const { post } = parse("## Why we hire\n\n### Why\n\n#### Deep\n\n## Why");

		expect(post?.headings).toEqual([
			{ depth: 2, text: "Why we hire", id: "why-we-hire" },
			{ depth: 3, text: "Why", id: "why" },
			{ depth: 2, text: "Why", id: "why-1" },
		]);
		expect(html("#### Deep")).toBe('<h4 id="deep">Deep</h4>');
	});

	it("keeps the id of GitHub's footnotes' label, which their links point to", () => {
		const source = "We hire.[^1]\n\n[^1]: In Cairo.";

		expect(parse(source).post?.headings).toEqual([]);
		expect(html(source)).toContain('id="footnote-label"');
	});

	it("reads at WORDS_PER_MINUTE, one minute at least", () => {
		const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");

		expect(parse("We hire.").post?.minutes).toBe(1);
		expect(parse(words(WORDS_PER_MINUTE * 3)).post?.minutes).toBe(3);
	});

	it("makes an image alone in its paragraph a figure, its title the caption", () => {
		expect(html('![A team](https://assets.xhire.net/a.png "Our team")')).toBe(
			'<figure><img src="https://assets.xhire.net/a.png" alt="A team"><figcaption>Our team</figcaption></figure>',
		);
		expect(html("![A team](https://assets.xhire.net/a.png)")).toBe(
			'<figure><img src="https://assets.xhire.net/a.png" alt="A team"></figure>',
		);
		// An image within a sentence stays in it.
		expect(html("See ![a](https://assets.xhire.net/a.png) here")).toBe(
			'<p>See <img src="https://assets.xhire.net/a.png" alt="a"> here</p>',
		);
	});

	it("makes a Callout an aside, a note unless its tone is given", () => {
		const { problems } = parse('<Callout tone="warning">\n\nMind the **gap**.\n\n</Callout>');

		expect(problems).toEqual([]);
		expect(html('<Callout tone="warning">\n\nMind the **gap**.\n\n</Callout>')).toBe(
			'<aside data-tone="warning"><p>Mind the <strong>gap</strong>.</p></aside>',
		);
		// Written on one line, it is still the block, not within a paragraph.
		expect(html("<Callout>A note.</Callout>")).toBe('<aside data-tone="note">A note.</aside>');
	});

	it("finds a component within a sentence, and keeps only its content", () => {
		const source = "We <Callout>hire</Callout> often.";

		expect(parse(source).problems).toEqual([
			{ kind: "placement", line: 1, column: 4, detail: "Callout" },
		]);
		expect(html(source)).toBe("<p>We <span>hire</span> often.</p>");
	});

	it("finds a top-level heading, as the title is the post's only one", () => {
		expect(parse("We hire.\n\n# Title").problems).toEqual([
			{ kind: "heading", line: 3, column: 1, detail: "#" },
		]);
	});

	it("finds expressions and imports, and leaves them out", () => {
		const source = 'import { x } from "y"\n\nHi {name}.\n\n{1 + 1}';

		expect(parse(source).problems).toEqual([
			{ kind: "import", line: 1, column: 1, detail: 'import { x } from "y"' },
			{ kind: "expression", line: 3, column: 4, detail: "name" },
			{ kind: "expression", line: 5, column: 1, detail: "1 + 1" },
		]);
		expect(html(source)).toBe("<div></div>\n<p>Hi <span></span>.</p>\n<div></div>");
	});

	it("finds tags that are not components, and keeps only their content", () => {
		const source = "<Chart>\n\nData.\n\n</Chart>\n\nA <span>word</span> and <>more</>.";

		expect(parse(source).problems).toEqual([
			{ kind: "element", line: 1, column: 1, detail: "Chart" },
			{ kind: "element", line: 7, column: 3, detail: "span" },
			{ kind: "element", line: 7, column: 25, detail: "<>" },
		]);
		expect(html(source)).toBe(
			"<div><p>Data.</p></div>\n<p>A <span>word</span> and <span>more</span>.</p>",
		);
	});

	it("finds a component's wrong attributes, and expressions among them", () => {
		const cases = [
			['<Callout tone="loud">Hi</Callout>', "attribute"],
			['<Callout mood="calm">Hi</Callout>', "attribute"],
			["<Callout open>Hi</Callout>", "attribute"],
			["<Callout tone={tone}>Hi</Callout>", "expression"],
			["<Callout {...props}>Hi</Callout>", "expression"],
		] as const;

		for (const [source, kind] of cases) {
			expect(parse(source).problems).toEqual([{ kind, line: 1, column: 1, detail: "Callout" }]);
			expect(html(source)).toBe("<p><span>Hi</span></p>");
		}
		expect(html('<Callout tone="loud">\n\nHi\n\n</Callout>')).toBe("<div><p>Hi</p></div>");
	});

	it("gives no post for a source that is not MDX, and where it breaks", () => {
		const { post, problems } = parse("We hire.\n\n<Callout");

		expect(post).toBeNull();
		expect(problems).toEqual([
			{
				kind: "syntax",
				line: 3,
				column: 9,
				detail: expect.stringContaining("Unexpected end of file"),
			},
		]);
	});

	it("lists problems in the order they come in the source", () => {
		const { problems } = parse("{b}\n\n# A\n\n{a}");

		expect(problems.map(({ line }) => line)).toEqual([1, 3, 5]);
	});
});
