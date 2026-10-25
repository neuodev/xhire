/** Text the user left empty means "not decided": null, rather than a meaningful empty string. */
export function orNull(value: string): string | null {
	const trimmed = value.trim();
	if (trimmed === "") return null;
	return trimmed;
}

/**
 * Text reduced to what a search should compare, so "مدينه نصر" finds "مدينة نصر" and
 * "nasr city" finds "Nasr City": lower case, no Latin accents, no Arabic diacritics or
 * tatweel, one spelling for the Arabic letters written several ways (hamza seats on alef,
 * alef maqsura, ta marbuta, hamza on waw or ya), and words separated by single spaces with
 * punctuation gone, except `#` and `+`, which tell C# and C++ from C.
 */
export function searchable(text: string): string {
	return text
		.toLowerCase()
		.normalize("NFKD")
		.replace(/[̀-ًͯ-ٰٟـ]/g, "")
		.replace(/[أإآٱ]/g, "ا")
		.replace(/[ىئ]/g, "ي")
		.replace(/ة/g, "ه")
		.replace(/ؤ/g, "و")
		.replace(/[^\p{L}\p{N}#+]+/gu, " ")
		.trim();
}

/**
 * Text with the digits an Arabic keyboard types made Western, the only digits the product
 * shows and stores: "٧" (Arabic-Indic) and "۷" (Persian, Extended Arabic-Indic) both become
 * "7", so "١٢ سنة" reads "12 سنة". Everything else is left as it is.
 */
export function westernDigits(text: string): string {
	return text
		.replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
		.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/** A camelCase name in our enums' kebab-case: bulletList → bullet-list, rJobs → r-jobs. */
export function kebab(name: string): string {
	return name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

/** Whether text is written in Arabic: it has an Arabic letter. */
export function isArabic(text: string): boolean {
	return /\p{Script=Arabic}/u.test(text);
}

/** One change to a text: exact text in it, and the text that replaces it (empty to delete it). */
export type TextEdit = { oldText: string; newText: string };

/** Why an edit does not apply: its old text is not in the text, or is in it more than once. */
export type EditFailure = "not-found" | "repeated";

/** The text edits leave, or the first one that does not apply, by its 0-based index, and why. */
export type EditResult =
	| { applied: true; text: string }
	| { applied: false; index: number; reason: EditFailure };

/**
 * A text with edits made in order, each to the text the ones before it left, as Claude's own text
 * editor makes them: an edit's old text must occur exactly once. All of them apply, or none.
 *   "Limit to 10 a second.", [10 → 20]            → "Limit to 20 a second."
 *   "Limit to 10 a second.", [10 → 20, 20 → 30]   → "Limit to 30 a second."
 *   "a b a", [a → c]                              → not applied: repeated, index 0
 *   "ab", [a → x, a → y]                          → not applied: not-found, index 1
 */
export function applyEdits(text: string, edits: readonly TextEdit[]): EditResult {
	return edits.reduce<EditResult>(
		(result, edit, index) => {
			if (!result.applied) return result;
			const reason = failureOf(result.text, edit.oldText);
			if (reason !== null) return { applied: false, index, reason };
			return { applied: true, text: replaceOnce(result.text, edit) };
		},
		{ applied: true, text },
	);
}

/**
 * Why old text can't be replaced in the text; null when it occurs exactly once. Occurrences may
 * overlap, and an empty old text occurs everywhere:
 *   "aaa", "aa" → repeated (at 0 and at 1)
 *   "abc", ""   → repeated
 */
function failureOf(text: string, oldText: string): EditFailure | null {
	const at = text.indexOf(oldText);
	if (at === -1) return "not-found";
	if (text.includes(oldText, at + 1)) return "repeated";
	return null;
}

/**
 * The text with its one occurrence of the old text replaced, by slicing rather than
 * String.replace, so a `$&` in the new text stays as written: "a-b", - → "$&" gives "a$&b".
 */
function replaceOnce(text: string, { oldText, newText }: TextEdit): string {
	const at = text.indexOf(oldText);
	return text.slice(0, at) + newText + text.slice(at + oldText.length);
}
