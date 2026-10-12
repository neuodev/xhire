/**
 * Removes the outer blank lines and the indentation common to every non-blank line of a
 * prompt's source, so prompts can be written indented inside code. Deterministic, and applied
 * to the source only, never to interpolated values.
 */
export function dedent(source: string): string {
	const lines = source
		.replaceAll("\r\n", "\n")
		.replace(/^\n/u, "")
		.replace(/\n[\t ]*$/u, "")
		.split("\n");
	if (lines.every((line) => line.trim().length === 0)) return "";

	const indents = lines
		.filter((line) => line.trim().length > 0)
		.map((line) => line.length - line.replace(/^[\t ]*/u, "").length);
	const common = Math.min(...indents);
	return lines.map((line) => line.slice(common)).join("\n");
}
