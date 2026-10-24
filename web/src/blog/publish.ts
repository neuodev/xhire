/**
 * What stops a language's text from being published: the fields it lacks, and the problems in
 * its MDX (parse). The editor's Publish shows them; the action publishes only a post with none.
 *
 *   publishProblems({ title: "Hiring", image: null, body: "Hi {name}", … })
 *   → { missing: ["image"], mdx: [{ kind: "expression", line: 1, column: 4, detail: "name" }] }
 */
import { LOCALES, type Locale } from "@xhire/common";
import type { PostText } from "@xhire/db/schemas";

import { type Problem, parse } from "@/blog/parse";

/** A field a published text must have: its title, its preview image, and its body. */
export type MissingField = "title" | "image" | "body";

/** What stops a language's text from being published. */
export type TextProblems = { missing: MissingField[]; mdx: Problem[] };

/** What stops each language of a post from being published; empty when nothing does. */
export type PostProblems = Partial<Record<Locale, TextProblems>>;

/** What stops the text from being published: none when it has every field and its MDX is clean. */
export function publishProblems(text: PostText): TextProblems {
	const missing: MissingField[] = [];
	if (text.title.trim() === "") missing.push("title");
	if (text.image === null) missing.push("image");
	if (text.body.trim() === "") missing.push("body");
	return { missing, mdx: parse(text.body).problems };
}

/**
 * What stops each language of the post from being published, the languages with nothing in the
 * way left out.
 *   ({ ar: ready, en: no image }) → { en: { missing: ["image"], mdx: [] } }
 */
export function postProblems(texts: Partial<Record<Locale, PostText>>): PostProblems {
	const problems: PostProblems = {};
	for (const locale of LOCALES) {
		const text = texts[locale];
		if (text === undefined) continue;
		const found = publishProblems(text);
		if (found.missing.length > 0 || found.mdx.length > 0) problems[locale] = found;
	}
	return problems;
}

/** Whether nothing stops the post from being published. */
export function isReady(problems: PostProblems): boolean {
	return Object.keys(problems).length === 0;
}
