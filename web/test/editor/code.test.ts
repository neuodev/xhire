import { CODE_LANGUAGES } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

import {
	DEFAULT_CODE_LANGUAGE,
	isReady,
	LANGUAGES,
	type Language,
	languageOf,
	load,
	loadAll,
	parser,
	startingLanguage,
	subscribe,
	tokensOf,
} from "@/editor/code";

/** A grammar the network lost: its import fails, as a missing chunk's would. */
vi.mock("shiki/langs/xml.mjs", () => {
	throw new Error("the network lost this chunk");
});

/** A language we highlight, by its id; throws for one we do not, a mistake in the test. */
function language(id: string): Language {
	const found = languageOf(id);
	if (found === null) throw new Error(`${id} should be a language we highlight`);
	return found;
}

/**
 * The colour of each token of one line of code, keyed by its text; throws while the grammar is
 * not ready, a mistake in the test.
 */
function colours(line: string, of: Language): Record<string, string | undefined> {
	const lines = tokensOf(line, of);
	if (lines === null) throw new Error(`the ${of.label} grammar should be ready`);
	const [tokens] = lines;
	if (tokens === undefined) throw new Error("the line should have tokens");
	return Object.fromEntries(tokens.map((token) => [token.content.trim(), token.color]));
}

describe("languageOf", () => {
	it("finds a language by its id or an alias, whatever its case", () => {
		expect(languageOf("typescript")?.label).toBe("TypeScript");
		expect(languageOf("ts")?.label).toBe("TypeScript");
		expect(languageOf(" TS ")?.label).toBe("TypeScript");
		expect(languageOf("c++")?.label).toBe("C++");
		expect(languageOf("yml")?.label).toBe("YAML");
	});

	it("knows none for no name, or one we do not highlight", () => {
		expect(languageOf(null)).toBeNull();
		expect(languageOf(undefined)).toBeNull();
		expect(languageOf("")).toBeNull();
		expect(languageOf("brainfuck")).toBeNull();
	});

	it("gives every language its own id and aliases", () => {
		const names = LANGUAGES.flatMap(({ id, aliases }) => [id, ...aliases]);
		expect(new Set(names).size).toBe(names.length);
	});
});

describe("load and tokensOf", () => {
	it("highlights nothing before a language's grammar is ready, then colours its tokens", async () => {
		const python = language("python");
		expect(tokensOf("def f(): pass", python)).toBeNull();

		const loading = load(python);
		expect(load(python)).toBe(loading);
		expect(isReady(python)).toBe(false);
		await loading;

		expect(isReady(python)).toBe(true);
		expect(colours("def f(x): return 1", python)).toMatchObject({
			def: "var(--code-token-keyword)",
			f: "var(--code-token-function)",
			"1": "var(--code-token-constant)",
		});
	});

	it("gives one array of tokens per line of the code", async () => {
		const json = language("json");
		await load(json);

		expect(tokensOf('{\n  "a": 1\n}', json)).toHaveLength(3);
	});

	it("tells whoever listens each time a grammar is ready, until they stop", async () => {
		const heard = vi.fn();
		const stop = subscribe(heard);
		await load(language("go"));
		stop();
		await load(language("rust"));

		expect(heard).toHaveBeenCalledTimes(1);
	});

	it("loads every grammar a list of blocks names, skipping what it does not know", async () => {
		await loadAll(["sql", "yml", "brainfuck"]);

		expect(isReady(language("sql"))).toBe(true);
		expect(isReady(language("yaml"))).toBe(true);
	});

	it("leaves a language plain when its grammar cannot load", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		const xml = language("xml");
		await load(xml);

		expect(isReady(xml)).toBe(false);
		expect(tokensOf("<a/>", xml)).toBeNull();
		expect(error).toHaveBeenCalledOnce();
		error.mockRestore();
	});
});

describe("parser", () => {
	/** A code block holding `content`, as the editor's plugin hands it to the parser. */
	const block = (content: string, name?: string) => ({
		content,
		language: name,
		pos: 0,
		size: content.length + 2,
	});

	it("leaves a block in no language, or one we do not highlight, plain", () => {
		expect(parser(block("ls -la"))).toEqual([]);
		expect(parser(block("+++", "brainfuck"))).toEqual([]);
	});

	it("waits for a grammar to load, then colours the block's tokens", async () => {
		const pending = parser(block("val a = 1", "kotlin"));
		expect(pending).toBeInstanceOf(Promise);
		await pending;

		const decorations = parser(block("val a = 1", "kt"));
		expect(Array.isArray(decorations) && decorations.length > 0).toBe(true);
	});

	it("leaves a block plain when its grammar cannot load", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		await load(language("xml"));

		expect(parser(block("<a/>", "xml"))).toEqual([]);
		error.mockRestore();
	});
});

describe("startingLanguage", () => {
	it("starts in the first of the job's skills candidates can code in, by any name", () => {
		expect(startingLanguage(["React", "TypeScript", "Go"])).toBe("typescript");
		expect(startingLanguage(["Golang", "Python"])).toBe("go");
		expect(startingLanguage(["C++"])).toBe("cpp");
	});

	it("starts in Python when no skill is one, highlighted or not", () => {
		expect(startingLanguage(["Figma", "YAML"])).toBe(DEFAULT_CODE_LANGUAGE);
		expect(startingLanguage([])).toBe("python");
	});

	it("offers only languages it highlights", () => {
		for (const id of CODE_LANGUAGES) expect(languageOf(id), id).not.toBeNull();
	});
});

/** Last, as it loads every grammar the tests above need not loaded yet. */
describe("LANGUAGES", () => {
	it("loads every language's grammar, and highlights each under its id and aliases", async () => {
		const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
		await Promise.all(LANGUAGES.map(load));

		for (const each of LANGUAGES.filter(({ id }) => id !== "xml")) {
			expect(isReady(each), each.label).toBe(true);
			for (const name of [each.id, ...each.aliases])
				expect(tokensOf("a", language(name)), name).not.toBeNull();
		}
		error.mockRestore();
	});
});
