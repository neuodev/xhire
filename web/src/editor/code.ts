import { CODE_LANGUAGES, type CodeLanguage } from "@xhire/common";
import type { Parser } from "prosemirror-highlight";
import { createParser } from "prosemirror-highlight/shiki";
import {
	createCssVariablesTheme,
	createHighlighterCoreSync,
	type LanguageRegistration,
	type ThemedToken,
} from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";

/**
 * Code, highlighted by its language wherever we show it: in the editor as it is typed, in a
 * reply or a document read-only, and in a published post. One Shiki highlighter does it all,
 * with VS Code's grammars, so JavaScript reads as JavaScript and Python as Python.
 *
 * A grammar loads the first time a block in its language shows (load), and every block in it
 * is highlighted from then on (tokensOf). A block in no language, or one we do not know, stays
 * plain: Shiki never guesses, which suits terminal sessions, file trees and grammars.
 *
 * The colours are CSS variables (--code-token-keyword…, globals.css), so light and dark both
 * follow the theme.
 */

/** A language code can be highlighted in. */
export type Language = {
	/** The name a block keeps after its opening fence (```typescript), as the menu writes it. */
	id: string;
	/** Its name as engineers write it, shown on the block. */
	label: string;
	/** The other names a fence may give it: ```ts is TypeScript. */
	aliases: readonly string[];
	/** Its grammar, imported the first time a block uses it. */
	grammar(): Promise<{ default: LanguageRegistration[] }>;
};

/**
 * Every language we highlight, in the menu's order: the ones our assessments and posts hold,
 * and the ones engineers write in most. Each id is a name Shiki knows, its own or an alias.
 */
export const LANGUAGES: readonly Language[] = [
	{
		id: "bash",
		label: "Bash",
		aliases: ["sh", "shell", "zsh"],
		grammar: () => import("shiki/langs/bash.mjs"),
	},
	{ id: "c", label: "C", aliases: [], grammar: () => import("shiki/langs/c.mjs") },
	{ id: "cpp", label: "C++", aliases: ["c++"], grammar: () => import("shiki/langs/cpp.mjs") },
	{
		id: "csharp",
		label: "C#",
		aliases: ["c#", "cs"],
		grammar: () => import("shiki/langs/csharp.mjs"),
	},
	{ id: "css", label: "CSS", aliases: [], grammar: () => import("shiki/langs/css.mjs") },
	{
		id: "dockerfile",
		label: "Dockerfile",
		aliases: ["docker"],
		grammar: () => import("shiki/langs/dockerfile.mjs"),
	},
	{ id: "go", label: "Go", aliases: ["golang"], grammar: () => import("shiki/langs/go.mjs") },
	{
		id: "graphql",
		label: "GraphQL",
		aliases: ["gql"],
		grammar: () => import("shiki/langs/graphql.mjs"),
	},
	{ id: "html", label: "HTML", aliases: [], grammar: () => import("shiki/langs/html.mjs") },
	{ id: "java", label: "Java", aliases: [], grammar: () => import("shiki/langs/java.mjs") },
	{
		id: "javascript",
		label: "JavaScript",
		aliases: ["js", "cjs", "mjs"],
		grammar: () => import("shiki/langs/javascript.mjs"),
	},
	{ id: "json", label: "JSON", aliases: [], grammar: () => import("shiki/langs/json.mjs") },
	{ id: "jsx", label: "JSX", aliases: [], grammar: () => import("shiki/langs/jsx.mjs") },
	{
		id: "kotlin",
		label: "Kotlin",
		aliases: ["kt", "kts"],
		grammar: () => import("shiki/langs/kotlin.mjs"),
	},
	{
		id: "markdown",
		label: "Markdown",
		aliases: ["md"],
		grammar: () => import("shiki/langs/markdown.mjs"),
	},
	{ id: "php", label: "PHP", aliases: [], grammar: () => import("shiki/langs/php.mjs") },
	{
		id: "python",
		label: "Python",
		aliases: ["py"],
		grammar: () => import("shiki/langs/python.mjs"),
	},
	{ id: "ruby", label: "Ruby", aliases: ["rb"], grammar: () => import("shiki/langs/ruby.mjs") },
	{ id: "rust", label: "Rust", aliases: ["rs"], grammar: () => import("shiki/langs/rust.mjs") },
	{ id: "sql", label: "SQL", aliases: [], grammar: () => import("shiki/langs/sql.mjs") },
	{ id: "swift", label: "Swift", aliases: [], grammar: () => import("shiki/langs/swift.mjs") },
	{ id: "tsx", label: "TSX", aliases: [], grammar: () => import("shiki/langs/tsx.mjs") },
	{
		id: "typescript",
		label: "TypeScript",
		aliases: ["ts", "cts", "mts"],
		grammar: () => import("shiki/langs/typescript.mjs"),
	},
	{ id: "xml", label: "XML", aliases: [], grammar: () => import("shiki/langs/xml.mjs") },
	{ id: "yaml", label: "YAML", aliases: ["yml"], grammar: () => import("shiki/langs/yaml.mjs") },
];

/** Our theme's name, as Shiki is asked for it. */
const THEME = "xhire";

/**
 * The one highlighter, its colours CSS variables under --code-: a keyword is drawn in
 * var(--code-token-keyword). DESIGN.md has no italic, so no token is given a font style.
 */
const highlighter = createHighlighterCoreSync({
	themes: [createCssVariablesTheme({ name: THEME, variablePrefix: "--code-", fontStyle: false })],
	langs: [],
	engine: createJavaScriptRegexEngine(),
});

/**
 * The language a block names, by its id or an alias, whatever its case; null for none, and
 * for one we do not highlight.
 *   "TypeScript" → TypeScript;  "ts" → TypeScript;  "brainfuck" → null;  null → null
 */
export function languageOf(name: string | null | undefined): Language | null {
	if (name === null || name === undefined) return null;
	const wanted = name.trim().toLowerCase();
	const found = LANGUAGES.find(({ id, aliases }) => id === wanted || aliases.includes(wanted));
	if (found === undefined) return null;
	return found;
}

/** The language a technical interview starts in when the job's skills name none it offers. */
export const DEFAULT_CODE_LANGUAGE: CodeLanguage = "python";

/**
 * The language a technical interview's editor starts in: the first of the job's skills, in
 * order, that candidates can code in (CODE_LANGUAGES); else DEFAULT_CODE_LANGUAGE.
 *   ["React", "TypeScript", "Go"] → typescript;  ["C++"] → cpp;  ["Figma"] → python
 */
export function startingLanguage(skills: readonly string[]): CodeLanguage {
	const offered = skills.flatMap((skill) =>
		CODE_LANGUAGES.filter((id) => id === languageOf(skill)?.id),
	);
	return offered.at(0) ?? DEFAULT_CODE_LANGUAGE;
}

/** A grammar once asked for: still loading, ready to highlight, or failed (its code stays plain). */
type Grammar = { status: "loading" | "ready" | "failed"; loaded: Promise<void> };

/** Each language's grammar, by id, from the first time it was asked for. */
const grammars = new Map<string, Grammar>();

/** Who hears that a grammar is ready: the blocks shown plain while it loaded. */
const listeners = new Set<() => void>();

/**
 * Loads the language's grammar, once: every later call gets the same load. It never fails: a
 * grammar that cannot load (a chunk the network lost) leaves its code plain, and says so in the
 * console.
 */
export function load(language: Language): Promise<void> {
	const known = grammars.get(language.id);
	if (known !== undefined) return known.loaded;
	const grammar: Grammar = {
		status: "loading",
		loaded: language.grammar().then(
			(imported) => {
				highlighter.loadLanguageSync(imported.default);
				grammar.status = "ready";
				for (const listener of listeners) listener();
			},
			(error: unknown) => {
				grammar.status = "failed";
				console.error(`could not load the ${language.label} grammar`, error);
			},
		),
	};
	grammars.set(language.id, grammar);
	return grammar.loaded;
}

/** Loads every grammar these blocks name, e.g. a post's before its page renders. */
export async function loadAll(names: readonly string[]): Promise<void> {
	const languages = names.flatMap((name) => {
		const language = languageOf(name);
		if (language === null) return [];
		return [language];
	});
	await Promise.all(languages.map(load));
}

/** Whether the language's grammar is loaded, so its code can be highlighted now. */
export function isReady(language: Language): boolean {
	return grammars.get(language.id)?.status === "ready";
}

/** Hears each time a grammar becomes ready; gives back how to stop hearing. */
export function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

/**
 * The code's lines, each as its tokens and their colours; null until the language's grammar is
 * ready, when the code is shown plain.
 *   tokensOf("const a = 1", TypeScript)
 *   → [[{ content: "const", color: "var(--code-token-keyword)" }, { content: " a ", … }, …]]
 */
export function tokensOf(code: string, language: Language): ThemedToken[][] | null {
	if (!isReady(language)) return null;
	return highlighter.codeToTokens(code, { lang: language.id, theme: THEME }).tokens;
}

/** prosemirror-highlight's own reading of Shiki's tokens, as the editor's decorations. */
const decorationsOf = createParser(highlighter, { theme: THEME });

/**
 * How the editor highlights a code block (prosemirror-highlight): plain in no language or one we
 * do not know; once its grammar loads, which the plugin waits for before it draws the block
 * again; then highlighted as it is typed.
 */
export const parser: Parser = (block) => {
	const language = languageOf(block.language);
	if (language === null) return [];
	const status = grammars.get(language.id)?.status;
	if (status === "ready") return decorationsOf({ ...block, language: language.id });
	if (status === "failed") return [];
	return load(language);
};
