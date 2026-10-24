/**
 * A slug suggested from a post's title, as the new post's composer fills its address while the
 * title is typed: its Latin letters and digits, lower case, accents dropped, the words joined by
 * single hyphens, within MAX_SLUG_LENGTH, cut at a word. A title with no Latin letters or digits
 * (an Arabic one) suggests none, for the admin to write.
 *   "How we hire in a week"       → "how-we-hire-in-a-week"
 *   "Café: 2026's best hires!"   → "cafe-2026-s-best-hires"
 *   an Arabic title               → ""
 */
import { MAX_SLUG_LENGTH } from "@xhire/db/schemas";

/** The marks Unicode's NFD splits off accented letters (é → e + U+0301), which a slug drops. */
const ACCENTS = /\p{Mark}/gu;

export function slugOf(title: string): string {
	const words = title
		.normalize("NFD")
		.replace(ACCENTS, "")
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((word) => word !== "");
	return words.reduce((slug, word) => {
		const longer = slug === "" ? word : `${slug}-${word}`;
		if (longer.length > MAX_SLUG_LENGTH) return slug;
		return longer;
	}, "");
}
