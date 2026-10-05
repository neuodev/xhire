// Text the user left empty means "not decided": null, rather than a meaningful empty string.
export function orNull(value: string): string | null {
	const trimmed = value.trim();
	if (trimmed === "") return null;
	return trimmed;
}

// Text reduced to what a search should compare, so "مدينه نصر" finds "مدينة نصر" and
// "nasr city" finds "Nasr City": lower case, no Latin accents, no Arabic diacritics or
// tatweel, one spelling for the Arabic letters written several ways (hamza seats on alef,
// alef maqsura, ta marbuta, hamza on waw or ya), and words separated by single spaces with
// punctuation gone, except `#` and `+`, which tell C# and C++ from C.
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

// Whether text is written in Arabic: it has an Arabic letter.
export function isArabic(text: string): boolean {
	return /\p{Script=Arabic}/u.test(text);
}
