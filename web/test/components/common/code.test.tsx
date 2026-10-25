import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CodeBlock } from "@/components/common/code";
import { type Language, languageOf, load, tokensOf } from "@/editor/code";

/** A language we highlight, by its id; throws for one we do not, a mistake in the test. */
function language(id: string): Language {
	const found = languageOf(id);
	if (found === null) throw new Error(`${id} should be a language we highlight`);
	return found;
}

describe("CodeBlock", () => {
	it("names its language at its top and colours its lines, a line break between each", async () => {
		const json = language("json");
		await load(json);
		const code = '{\n  "a": 1\n}';
		const html = renderToStaticMarkup(
			<CodeBlock code={code} language={json} lines={tokensOf(code, json)} />,
		);

		expect(html).toContain(">JSON</div>");
		expect(html).toContain('<span style="color:var(--code-token-constant)">1</span>');
		expect(html.match(/\n/g)).toHaveLength(2);
	});

	it("shows its code as typed while it has nothing to colour it with", () => {
		const html = renderToStaticMarkup(
			<CodeBlock code="SELECT 1;" language={language("sql")} lines={null} />,
		);

		expect(html).toContain(">SQL</div>");
		expect(html).toContain("<code>SELECT 1;</code>");
	});

	it("has no top strip in no language, its code 16px from every edge", () => {
		const html = renderToStaticMarkup(<CodeBlock code="ls" language={null} lines={null} />);

		expect(html).not.toContain("</div><pre");
		expect(html).toContain('data-headless="true"');
	});

	it("reads left to right in either language", () => {
		const html = renderToStaticMarkup(<CodeBlock code="ls" language={null} lines={null} />);

		expect(html).toMatch(/^<div dir="ltr"/);
	});
});
