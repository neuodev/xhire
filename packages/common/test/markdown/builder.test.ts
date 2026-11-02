import { describe, expect, it } from "vitest";

import { md } from "@/markdown/builder";

describe("md", () => {
	it("prints a document as its title and blocks, a blank line between them", () => {
		const document = md.document("Plan", md.text("A token bucket."), md.field("Minutes", "27"));

		expect(document.print()).toBe("# Plan\n\nA token bucket.\n\n**Minutes:** 27");
	});

	it("puts a section nested in a section one heading deeper, counting no level by hand", () => {
		const document = md.document(
			"Plan",
			md.section("code-reading", md.section("src/a.ts:1-3", md.text("What happens?"))),
			md.section("change", md.text("Where would you start?")),
		);

		expect(document.print()).toBe(
			"# Plan\n\n## code-reading\n\n### src/a.ts:1-3\n\nWhat happens?\n\n## change\n\nWhere would you start?",
		);
	});

	it("prints a section with nothing in it as its heading alone", () => {
		expect(md.document("Plan", md.section("change")).print()).toBe("# Plan\n\n## change");
		expect(md.document("Plan").print()).toBe("# Plan");
	});

	it("refuses sections nested past Markdown's deepest heading", () => {
		const sixth = md.section("6", md.text("deepest"));
		const nested = [5, 4, 3, 2].reduce((inner, level) => md.section(String(level), inner), sixth);

		expect(md.document("1", nested).print()).toContain("###### 6");
		expect(() => md.document("1", md.section("too deep", nested)).print()).toThrow(
			/no heading deeper than 6/,
		);
	});

	it("refuses a title Markdown cannot hold", () => {
		expect(() => md.section("# Plan")).toThrow(/title # Plan is invalid/);
		expect(() => md.section("two\nlines")).toThrow(/is invalid/);
		expect(() => md.document("")).toThrow(/is invalid/);
	});

	it("prints a list, one item a line, leaving out an empty one with no gap", () => {
		const document = md.document("Plan", md.list(["a", "b"]), md.list([]), md.text("c"));

		expect(document.print()).toBe("# Plan\n\n- a\n- b\n\nc");
	});

	it("fences code, in its language when it is known", () => {
		expect(md.document("Plan", md.code("const a = 1;", "ts")).print()).toBe(
			"# Plan\n\n```ts\nconst a = 1;\n```",
		);
		expect(md.document("Plan", md.code("plain")).print()).toBe("# Plan\n\n```\nplain\n```");
	});

	it("fences code longer than any run of backticks in it, so none closes it", () => {
		const code = "```ts\nconst a = `b`;\n```";

		expect(md.document("Plan", md.code(code)).print()).toBe(
			`# Plan\n\n\`\`\`\`\n${code}\n\`\`\`\``,
		);
	});

	it("makes a block from a value, and leaves none without it, with no gap", () => {
		/** A document whose field holds this value, between two paragraphs. */
		const printWithTruth = (value: string | null | undefined) =>
			md
				.document(
					"Plan",
					md.text("a"),
					md.when(value, (truth) => md.field("Truth", truth)),
					md.text("b"),
				)
				.print();

		expect(printWithTruth("It holds.")).toBe("# Plan\n\na\n\n**Truth:** It holds.\n\nb");
		expect(printWithTruth(null)).toBe("# Plan\n\na\n\nb");
		expect(printWithTruth(undefined)).toBe("# Plan\n\na\n\nb");
	});

	it("keeps a value that is present though empty", () => {
		const block = md.when("", (text) => md.field("Truth", text));

		expect(md.document("Plan", block).print()).toBe("# Plan\n\n**Truth:** ");
	});
});
