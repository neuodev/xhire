import { describe, expect, it } from "vitest";

import { escapeBraces } from "@/blog/braces";
import { parse } from "@/blog/parse";

describe("escapeBraces", () => {
	it("escapes braces in text, so MDX reads them as typed", () => {
		const escaped = escapeBraces("We hire in a {week}.");

		expect(escaped).toBe("We hire in a \\{week\\}.");
		expect(parse(escaped).problems).toEqual([]);
	});

	it("leaves inline code and braces escaped already as they are", () => {
		expect(escapeBraces("Run `{ a: 1 }` and ``{`x`}`` and \\{this\\}.")).toBe(
			"Run `{ a: 1 }` and ``{`x`}`` and \\{this\\}.",
		);
	});

	it("leaves fenced code blocks as they are, whatever their fence", () => {
		const markdown = "```\nconst a = {};\n```\n\n~~~~\n{b}\n~~~~\n\n{c}";

		expect(escapeBraces(markdown)).toBe("```\nconst a = {};\n```\n\n~~~~\n{b}\n~~~~\n\n\\{c\\}");
	});

	it("keeps a block whose fence is not closed as code to the end", () => {
		expect(escapeBraces("```\n{a}")).toBe("```\n{a}");
	});
});
