import { renderInEnglish } from "@test/intl";
import { describe, expect, it } from "vitest";

import { MARK_CLOSE, MARK_OPEN, Markdown } from "@/components/common/markdown";

/** The value as Markdown renders it, in the field look. */
function render(value: string): string {
	return renderInEnglish(<Markdown value={value} />);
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

	it("never lets a link run a script", () => {
		expect(render("[run](javascript:alert(1))")).not.toContain("alert(1)");
	});

	it("shows an image with an address that can be fetched", () => {
		expect(render("![a](/r/questions/a.png)")).toContain('src="/r/questions/a.png"');
		expect(render("![a](https://x.dev/a.png)")).toContain('src="https://x.dev/a.png"');
	});

	it("leaves out an image at a path of its own repository", () => {
		expect(render("before ![a](docs/shot.png)")).not.toContain("<img");
	});

	it("marks the runs between the marks in the class asked for, across bold, leaving bold bold", () => {
		const value = `around ${MARK_OPEN}six${MARK_CLOSE} **years of ${MARK_OPEN}Go**, today${MARK_CLOSE}.`;

		expect(renderInEnglish(<Markdown value={value} marked="shade" />)).toBe(
			'<div class="editor text-body-md text-ink"><p dir="auto">around <mark class="shade">six</mark> <strong>years of <mark class="shade">Go</mark></strong><mark class="shade">, today</mark>.</p></div>',
		);
	});

	it("leaves the marks' syntax around Markdown's own as it reads, an empty run drawing nothing", () => {
		const value = `around ${MARK_OPEN}**${MARK_CLOSE}five years${MARK_OPEN}**${MARK_CLOSE} of`;

		expect(renderInEnglish(<Markdown value={value} marked="shade" />)).toContain(
			"around <strong>five years</strong> of",
		);
	});

	it("sets $$ math as formulas only when asked, and leaves a single $ a dollar", () => {
		const value = "Each costs $100, in $$O(n^2)$$ time.\n\n$$\n\\sum_i x_i\n$$";

		const plain = render(value);
		const math = renderInEnglish(<Markdown value={value} math />);

		expect(plain).toContain("$$O(n^2)$$");
		expect(math).toContain("Each costs $100, in ");
		expect(math).not.toContain("O(n^2)");
		expect(math).not.toContain("\\sum");
	});

	it("sets raised and lowered runs as superscripts and subscripts, code included", () => {
		const html = render("For xᵢ in `[-2³¹, 2³¹ - 1]`:\n\n```\n10⁹ + 7\n```");

		expect(html).toContain(
			"For x<sub>i</sub> in <code>[-2<sup>31</sup>, 2<sup>31</sup> - 1]</code>",
		);
		expect(html).toContain("<code>10<sup>9</sup> + 7</code>");
	});

	it("leaves a formula's text whole for KaTeX", () => {
		expect(renderInEnglish(<Markdown value="$$x²$$" math />)).not.toContain("<sup>");
	});

	it("draws a code block as every one of ours is, its language named", () => {
		const html = render("```py\nprint(1)\n```");

		expect(html).toContain(">Python</span>");
		expect(html).toContain("<code>print(1)</code>");
	});
});
