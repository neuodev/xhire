import { describe, expect, it } from "vitest";

import { fileMode, languageMode, loadModes, readMode, readNeededModes } from "@/editor/modes";

/** A file of every extension we colour, so every colouring is named by one. */
const EVERY_EXTENSION = [
	"bash",
	"c",
	"cc",
	"cjs",
	"cpp",
	"cs",
	"css",
	"go",
	"h",
	"hpp",
	"htm",
	"html",
	"java",
	"js",
	"json",
	"jsx",
	"kt",
	"markdown",
	"md",
	"mjs",
	"php",
	"py",
	"rb",
	"rs",
	"sh",
	"sql",
	"swift",
	"toml",
	"ts",
	"tsx",
	"xml",
	"yaml",
	"yml",
].map((extension) => ({ path: `src/a.${extension}` }));

describe("languageMode", () => {
	it("colours a language by its own mode, and PHP by C's", () => {
		expect(languageMode("python")).toBe("python");
		expect(languageMode("php")).toBe("c");
	});
});

describe("fileMode", () => {
	it("colours a file by its extension, and gives none for one shown as plain text", () => {
		expect(fileMode("src/a.tsx")).toBe("typescript");
		expect(fileMode("Makefile")).toBeNull();
	});
});

describe("readNeededModes", () => {
	it("names each colouring the files use once, and the starting language's", () => {
		const files = [
			{ path: "src/a.ts" },
			{ path: "src/b.ts" },
			{ path: "README.md" },
			{ path: "Makefile" },
		];

		expect(readNeededModes({ files, language: "python" })).toEqual([
			"typescript",
			"markdown",
			"python",
		]);
	});

	it("names the starting language's alone with no repository", () => {
		expect(readNeededModes({ files: null, language: "go" })).toEqual(["go"]);
	});

	it("names only the files' where no code is written", () => {
		expect(readNeededModes({ files: [{ path: "src/a.ts" }], language: null })).toEqual([
			"typescript",
		]);
	});
});

describe("loadModes", () => {
	it("has none before it is fetched, then keeps every one fetched", async () => {
		const every = readNeededModes({ files: EVERY_EXTENSION, language: "python" });
		expect(readMode("yaml")).toBeNull();

		await loadModes(every);

		for (const name of every) expect(readMode(name), name).not.toBeNull();
	});

	it("keeps the one fetched, rather than fetching it again", async () => {
		await loadModes(["go"]);
		const first = readMode("go");

		await loadModes(["go"]);

		expect(readMode("go")).toBe(first);
	});
});
