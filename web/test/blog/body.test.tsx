import { renderInEnglish } from "@test/intl";
import type { Root } from "hast";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Body } from "@/blog/body";
import { parse } from "@/blog/parse";
import { loadAll } from "@/editor/code";

/** The post's body as its page renders it, for a source that must parse. */
function render(source: string): string {
	const { post } = parse(source);
	if (post === null) throw new Error("the source should parse");
	return renderInEnglish(<Body tree={post.tree} />);
}

/** A post with every element Body styles. */
const EVERYTHING = `
# Title

## Why

### How

#### Deep

We **hire** _well_ ~~badly~~ with \`code\`.

- One
- Two

1. First

> Said.

---

\`\`\`
plain code
\`\`\`

![A team](https://assets.xhire.net/a.png "Our team")

See ![icon](https://assets.xhire.net/i.png) inline.

<Callout tone="warning">Mind it.</Callout>

| Role | City |
| - | - |
| Engineer | Cairo |
`;

describe("Body", () => {
	it("styles every element a post can hold", () => {
		const html = render(EVERYTHING);

		for (const tag of [
			"h2",
			"h3",
			"h4",
			"p",
			"strong",
			"em",
			"del",
			"code",
			"ul",
			"ol",
			"li",
			"blockquote",
			"hr",
			"pre",
			"figure",
			"img",
			"figcaption",
			"aside",
			"table",
			"thead",
			"tbody",
			"th",
			"td",
		])
			expect(html).toMatch(new RegExp(`<${tag}[^>]* class="[^"]+"`));
		// The title's level is the page's own: a stray # reads as a section.
		expect(html).toContain('<h2 id="title"');
		expect(html).toContain('data-tone="warning"');
	});

	it("reads code left to right, whatever the post's language", () => {
		expect(render("Run `pnpm dev`.")).toContain('<code dir="ltr"');
		expect(render("```\nls\n```")).toContain('<div dir="ltr"');
	});

	it("names a code block's language and colours its code, once its grammar is loaded", async () => {
		await loadAll(["ts"]);
		const html = render("```ts\nconst a = 1;\n```");

		expect(html).toContain(">TypeScript</span>");
		expect(html).toContain('<span style="color:var(--code-token-keyword)">const</span>');
		// Markdown's closing line break is not a line of code.
		expect(html).toMatch(/;<\/span><\/code>/);
	});

	it("names a block's language but leaves it plain while its grammar is not loaded", () => {
		const html = render("```rust\nfn main() {}\n```");

		expect(html).toContain(">Rust</span>");
		expect(html).toContain("<code>fn main() {}</code>");
	});

	it("leaves a block in no language, or one we do not highlight, plain and unnamed", () => {
		for (const fence of ["```", "```brainfuck"]) {
			const html = render(`${fence}\n+++\n\`\`\``);
			expect(html).toContain("<code>+++</code>");
			expect(html).not.toContain('<span class="px-2">');
		}
	});

	it("draws an empty block", () => {
		expect(render("```ts\n```")).toContain("<code></code>");
	});

	it("draws anything else a pre holds as it came", () => {
		const tree: Root = {
			type: "root",
			children: [
				{
					type: "element",
					tagName: "pre",
					properties: {},
					children: [{ type: "text", value: "as written" }],
				},
			],
		};

		expect(renderToStaticMarkup(<Body tree={tree} />)).toContain(">as written</pre>");
	});

	it("loads images lazily", () => {
		expect(render("![A team](https://assets.xhire.net/a.png)")).toContain('loading="lazy"');
	});

	it("opens a link elsewhere in a new tab, and ours and a section's in place", () => {
		const elsewhere = render("[Clef](https://clef.ai)");
		const ours = render("[Pricing](/pricing)");
		const section = render("[Why](#why)");

		expect(elsewhere).toContain('target="_blank"');
		expect(elsewhere).toContain('rel="noopener noreferrer"');
		expect(ours).toContain('href="/pricing"');
		expect(ours).not.toContain("target=");
		expect(section).toContain('href="#why"');
		expect(section).not.toContain("target=");
		for (const link of [elsewhere, ours, section]) expect(link).toContain('data-track="blog-link"');
	});
});
