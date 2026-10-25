import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { Markdown } from "@/components/common/markdown";

/** The value as Markdown renders it, in the field look. */
function render(value: string): string {
	return renderToStaticMarkup(<Markdown value={value} />);
}

describe("Markdown", () => {
	it("renders each block in its own text's direction, in the editor's style", () => {
		expect(render("## Role\n\n- Arabic\n- English")).toBe(
			'<div class="editor text-body-md text-ink"><h2 dir="auto">Role</h2>\n<ul>\n<li dir="auto">Arabic</li>\n<li dir="auto">English</li>\n</ul></div>',
		);
	});

	it("drops raw HTML's tags, keeping only the text between them", () => {
		expect(render('Hi <script>alert(1)</script><img src="x" onerror="alert(1)">')).toBe(
			'<div class="editor text-body-md text-ink"><p dir="auto">Hi alert(1)</p></div>',
		);
	});

	it("opens links in a new tab, telling the site nothing of ours", () => {
		expect(render("[xhire](https://xhire.net)")).toContain(
			'<a href="https://xhire.net" target="_blank" rel="noopener noreferrer nofollow">xhire</a>',
		);
	});

	it("draws a code block as every one of ours is, its language named", () => {
		const html = render("```py\nprint(1)\n```");

		expect(html).toContain(">Python</div>");
		expect(html).toContain("<code>print(1)</code>");
	});
});
