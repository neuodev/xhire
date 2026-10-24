/**
 * Markdown made safe for MDX, which takes `{…}` as code to run: every brace outside code is
 * escaped, so it reads as the text typed. Inline code (`{a}`) and fenced code blocks keep theirs,
 * as MDX takes code as it is, and a brace escaped already stays as it is.
 *   "We hire in a {week}."        → "We hire in a \{week\}."
 *   "Run `{ a: 1 }` and \{this\}" → unchanged
 */

/** A line opening or closing a fenced code block: three backticks or tildes, or more. */
const FENCE = /^\s*(`{3,}|~{3,})/;

/**
 * Within a line: an inline code span (backticks, then anything, then as many backticks), a
 * brace escaped already, or a brace.
 */
const CODE_OR_BRACE = /(`+)[\s\S]*?\1|\\?[{}]/g;

export function escapeBraces(markdown: string): string {
	// The fence of the code block the lines are in; null outside one.
	let fence: string | null = null;
	return markdown
		.split("\n")
		.map((line) => {
			const marker = FENCE.exec(line)?.at(1);
			if (fence !== null) {
				if (marker?.startsWith(fence) === true) fence = null;
				return line;
			}
			if (marker !== undefined) {
				fence = marker;
				return line;
			}
			return line.replace(CODE_OR_BRACE, (found) => {
				if (found.startsWith("`") || found.startsWith("\\")) return found;
				return `\\${found}`;
			});
		})
		.join("\n");
}
