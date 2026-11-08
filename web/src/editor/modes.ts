import { type Language, StreamLanguage } from "@codemirror/language";
import type { CodeLanguage } from "@xhire/common";

import { readExtension } from "@/repository/preview";

/**
 * How code is coloured in the technical interview's editors (mirror.ts), each colouring a chunk
 * of its own, fetched only when needed: the ones the candidate's repository's files and their
 * starting language use as the page gets ready (technical.tsx), any other as they pick its
 * language. Once fetched, a colouring is kept here for the page's life, so an editor reads it
 * at once (readMode).
 */

/**
 * Each colouring, and how to fetch it: Markdown's is Lezer's GitHub-flavoured grammar, as
 * CodeMirror's legacy modes have none; every other is a legacy mode.
 */
const LOADERS = {
	c: async () => StreamLanguage.define((await import("@codemirror/legacy-modes/mode/clike")).c),
	cpp: async () => StreamLanguage.define((await import("@codemirror/legacy-modes/mode/clike")).cpp),
	csharp: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/clike")).csharp),
	java: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/clike")).java),
	kotlin: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/clike")).kotlin),
	css: async () => StreamLanguage.define((await import("@codemirror/legacy-modes/mode/css")).css),
	go: async () => StreamLanguage.define((await import("@codemirror/legacy-modes/mode/go")).go),
	javascript: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/javascript")).javascript),
	json: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/javascript")).json),
	markdown: async () => (await import("@codemirror/lang-markdown")).markdownLanguage,
	typescript: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/javascript")).typescript),
	python: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/python")).python),
	ruby: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/ruby")).ruby),
	rust: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/rust")).rust),
	shell: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/shell")).shell),
	sql: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/sql")).standardSQL),
	swift: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/swift")).swift),
	toml: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/toml")).toml),
	html: async () => StreamLanguage.define((await import("@codemirror/legacy-modes/mode/xml")).html),
	xml: async () => StreamLanguage.define((await import("@codemirror/legacy-modes/mode/xml")).xml),
	yaml: async () =>
		StreamLanguage.define((await import("@codemirror/legacy-modes/mode/yaml")).yaml),
} satisfies Record<string, () => Promise<Language>>;

/** A colouring's name (LOADERS). */
export type ModeName = keyof typeof LOADERS;

/** How each language the candidate codes in is coloured. PHP has no mode of its own, and C's is close to it. */
const LANGUAGE_MODES: Record<CodeLanguage, ModeName> = {
	c: "c",
	cpp: "cpp",
	csharp: "csharp",
	go: "go",
	java: "java",
	javascript: "javascript",
	kotlin: "kotlin",
	php: "c",
	python: "python",
	ruby: "ruby",
	rust: "rust",
	sql: "sql",
	swift: "swift",
	typescript: "typescript",
};

/** How a repository's files are coloured, by extension. Any other shows as plain text. */
const FILE_MODES: Record<string, ModeName> = {
	bash: "shell",
	c: "c",
	cc: "cpp",
	cjs: "javascript",
	cpp: "cpp",
	cs: "csharp",
	css: "css",
	go: "go",
	h: "c",
	hpp: "cpp",
	htm: "html",
	html: "html",
	java: "java",
	js: "javascript",
	json: "json",
	jsx: "javascript",
	kt: "kotlin",
	markdown: "markdown",
	md: "markdown",
	mjs: "javascript",
	php: "c",
	py: "python",
	rb: "ruby",
	rs: "rust",
	sh: "shell",
	sql: "sql",
	swift: "swift",
	toml: "toml",
	ts: "typescript",
	tsx: "typescript",
	xml: "xml",
	yaml: "yaml",
	yml: "yaml",
};

/** The colourings fetched so far, by name. */
const loaded = new Map<ModeName, Language>();

/** The colouring of code in `language`: php → c. */
export function languageMode(language: CodeLanguage): ModeName {
	return LANGUAGE_MODES[language];
}

/** The colouring of the file at `path`, by its extension; null for one shown as plain text. */
export function fileMode(path: string): ModeName | null {
	const mode = FILE_MODES[readExtension(path)];
	if (mode === undefined) return null;
	return mode;
}

/**
 * The colourings the page gets ready with: each its repository's files use, once, and the one of
 * the language the candidate starts in; only that one with no repository:
 *   files src/a.ts, src/b.ts, README.md, Makefile, python → ["typescript", "markdown", "python"]
 *   no repository, go                                    → ["go"]
 *   files src/a.ts, no language                          → ["typescript"]
 */
export function readNeededModes({
	files,
	language,
}: {
	/** The repository's files; null with no repository. */
	files: readonly { path: string }[] | null;
	/** The language the candidate starts in; null where no code is written. */
	language: CodeLanguage | null;
}): ModeName[] {
	const start = language === null ? [] : [languageMode(language)];
	if (files === null) return start;
	const used = files.map((file) => fileMode(file.path)).filter((mode) => mode !== null);
	return [...new Set([...used, ...start])];
}

/** Fetches each colouring not fetched yet, and keeps it; resolves once all are here. */
export async function loadModes(names: readonly ModeName[]): Promise<void> {
	const missing = names.filter((name) => !loaded.has(name));
	await Promise.all(missing.map(async (name) => loaded.set(name, await LOADERS[name]())));
}

/** A colouring fetched already; null for one not fetched (yet), which shows as plain text. */
export function readMode(name: ModeName): Language | null {
	const mode = loaded.get(name);
	if (mode === undefined) return null;
	return mode;
}
