import type { Root } from "hast";
import { describe, expect, it } from "vitest";

import { codeLanguages, languageClass } from "@/blog/code";
import { parse } from "@/blog/parse";

/** A post's parsed tree, for a source that must parse. */
function treeOf(source: string): Root {
	const { post } = parse(source);
	if (post === null) throw new Error("the source should parse");
	return post.tree;
}

describe("languageClass", () => {
	it("reads the language a code element's classes name", () => {
		expect(languageClass("language-ts")).toBe("ts");
		expect(languageClass("shiki language-sql")).toBe("sql");
	});

	it("reads none from no classes, or none naming a language", () => {
		expect(languageClass(undefined)).toBeNull();
		expect(languageClass("")).toBeNull();
		expect(languageClass("shiki")).toBeNull();
	});
});

describe("codeLanguages", () => {
	it("lists the languages a post's blocks name, each once, in order", () => {
		const tree = treeOf(
			[
				"```ts\nconst a = 1;\n```",
				"```sql\nSELECT 1;\n```",
				"```ts\nconst b = 2;\n```",
				"```\nplain\n```",
				"Run `pnpm dev`.",
			].join("\n\n"),
		);

		expect(codeLanguages(tree)).toEqual(["ts", "sql"]);
	});

	it("lists none for a post without code blocks", () => {
		expect(codeLanguages(treeOf("We hire in a week."))).toEqual([]);
	});

	it("lists none for code whose classes name no language", () => {
		const tree: Root = {
			type: "root",
			children: [
				{ type: "element", tagName: "code", properties: { className: ["shiki"] }, children: [] },
			],
		};

		expect(codeLanguages(tree)).toEqual([]);
	});
});
