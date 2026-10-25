import { renderInEnglish } from "@test/intl";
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
	it("names its language in its corner and colours its lines, a line break between each", async () => {
		const json = language("json");
		await load(json);
		const code = '{\n  "a": 1\n}';
		const html = renderInEnglish(
			<CodeBlock code={code} language={json} lines={tokensOf(code, json)} />,
		);

		expect(html).toContain(">JSON</span>");
		expect(html).toContain('<span style="color:var(--code-token-constant)">1</span>');
		expect(html.slice(html.indexOf("<code>")).match(/\n/g)).toHaveLength(2);
	});

	it("sets a raised run in a coloured line as a superscript", async () => {
		const python = language("py");
		await load(python);
		const code = "MOD = 10⁹ + 7";
		const html = renderInEnglish(
			<CodeBlock code={code} language={python} lines={tokensOf(code, python)} />,
		);

		expect(html).toContain("<sup>9</sup>");
		expect(html).not.toContain("⁹");
	});

	it("shows its code as typed while it has nothing to colour it with", () => {
		const html = renderInEnglish(
			<CodeBlock code="SELECT 1;" language={language("sql")} lines={null} />,
		);

		expect(html).toContain(">SQL</span>");
		expect(html).toContain("<code>SELECT 1;</code>");
	});

	it("names no language for plain text, but still offers to copy it", () => {
		const html = renderInEnglish(<CodeBlock code="ls" language={null} lines={null} />);

		expect(html).not.toContain('<span class="px-2">');
		expect(html).toContain('aria-label="Copy the code"');
	});

	it("numbers its lines, a last empty one too", () => {
		const html = renderInEnglish(<CodeBlock code={"a\nb\n"} language={null} lines={null} />);

		expect(html).toMatch(/>1\n2\n3<\/div>/);
	});

	it("reads left to right in either language", () => {
		const html = renderInEnglish(<CodeBlock code="ls" language={null} lines={null} />);

		expect(html).toMatch(/^<div dir="ltr"/);
	});
});
