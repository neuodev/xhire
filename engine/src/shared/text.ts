/**
 * The text, truncated to `max` characters with an ellipsis, which counts as one of them:
 *
 *   { text: "abcdef", max: 4 } → "abc…"
 *   { text: "abc", max: 4 }    → "abc"
 */
export function truncateText({
	text,
	max,
}: {
	/** The text. */
	text: string;
	/** The most characters to keep, the ellipsis included. */
	max: number;
}): string {
	if (text.length <= max) return text;
	return `${text.slice(0, max - 1)}…`;
}

/**
 * The text, truncated as truncateText does, or null when there is none:
 *
 *   { text: "abcdef", max: 4 } → "abc…"
 *   { text: null, max: 4 }     → null
 */
export function truncateNullable({
	text,
	max,
}: {
	/** The text; null when there is none. */
	text: string | null;
	/** The most characters to keep, the ellipsis included. */
	max: number;
}): string | null {
	if (text === null) return null;
	return truncateText({ text, max });
}
