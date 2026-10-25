import type { Root } from "hast";
import type { ReactNode } from "react";
import { visit } from "unist-util-visit";
import { z } from "zod";

/**
 * A post's code blocks, and the languages they are written in: the post's page loads those
 * languages' grammars (editor/code.ts) before it renders, so Body draws every block highlighted
 * from the first paint, on the server, with nothing left for the browser to do.
 */

/** The class Markdown gives a code block's element after its fence's language: language-ts. */
const LANGUAGE_CLASS = /^language-(\S+)$/;

/**
 * The language a code element's classes name; null for none.
 *   "language-ts" → "ts";  "shiki language-sql" → "sql";  "" → null;  undefined → null
 */
export function languageClass(className: string | undefined): string | null {
	if (className === undefined) return null;
	const named = className
		.split(" ")
		.map((name) => LANGUAGE_CLASS.exec(name)?.at(1))
		.find((language) => language !== undefined);
	if (named === undefined) return null;
	return named;
}

/** A hast element's classes, as remark-rehype writes them: ["language-ts"]. */
const ClassesSchema = z.array(z.string());

/**
 * The languages a post's code blocks name, each once, in the order they first appear.
 *   ```ts, ```sql, ```ts, ``` (none) → ["ts", "sql"]
 */
export function codeLanguages(tree: Root): string[] {
	const languages = new Set<string>();
	visit(tree, "element", (element) => {
		if (element.tagName !== "code") return;
		const classes = ClassesSchema.safeParse(element.properties.className);
		if (!classes.success) return;
		const language = languageClass(classes.data.join(" "));
		if (language !== null) languages.add(language);
	});
	return [...languages];
}

/**
 * A block's `code` element, as hast-util-to-jsx-runtime hands it to a `pre` component: its classes (the
 * language's among them) and its text, none in an empty block.
 */
const BlockSchema = z.looseObject({
	props: z.strictObject({ className: z.string().optional(), children: z.string().default("") }),
});

/**
 * What a block holds: its code, without the line break Markdown ends every block's text with,
 * and its classes; null for anything but one `code` element.
 *   <code className="language-ts">const a = 1\n</code> → { code: "const a = 1", className: "language-ts" }
 */
export function blockIn(
	children: ReactNode,
): { code: string; className: string | undefined } | null {
	const parsed = BlockSchema.safeParse(children);
	if (!parsed.success) return null;
	const { className, children: text } = parsed.data.props;
	return { code: text.replace(/\n$/, ""), className };
}
