import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Body } from "@/blog/body";
import { parse } from "@/blog/parse";

/** The post's body as its page renders it, for a source that must parse. */
function render(source: string): string {
	const { post } = parse(source);
	if (post === null) throw new Error("the source should parse");
	return renderToStaticMarkup(<Body tree={post.tree} />);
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
