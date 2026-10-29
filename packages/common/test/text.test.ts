import { describe, expect, it } from "vitest";

import { applyEdits, isArabic, kebab, orNull, searchable, westernDigits } from "@/text";

describe("westernDigits", () => {
	it("turns Arabic-Indic and Persian digits into Western ones", () => {
		expect(westernDigits("٠١٢٣٤٥٦٧٨٩")).toBe("0123456789");
		expect(westernDigits("۰۱۲۳۴۵۶۷۸۹")).toBe("0123456789");
	});

	it("leaves everything else as it is", () => {
		expect(westernDigits("١٢ سنة")).toBe("12 سنة");
		expect(westernDigits(" 3.5 years ")).toBe(" 3.5 years ");
	});
});

describe("kebab", () => {
	it("turns camelCase names into kebab-case", () => {
		expect(kebab("bulletList")).toBe("bullet-list");
		expect(kebab("rJobs")).toBe("r-jobs");
	});

	it("leaves a lower-case name as it is", () => {
		expect(kebab("bold")).toBe("bold");
	});
});

describe("orNull", () => {
	it("turns empty and blank text into null", () => {
		expect(orNull("")).toBeNull();
		expect(orNull("  \n ")).toBeNull();
	});

	it("keeps other text, trimmed", () => {
		expect(orNull("  Cairo ")).toBe("Cairo");
	});
});

describe("searchable", () => {
	it("lower-cases, drops accents and punctuation, and collapses spaces", () => {
		expect(searchable("  Nasr   City, Cairo! ")).toBe("nasr city cairo");
		expect(searchable("Héliopolis")).toBe("heliopolis");
		expect(searchable("6th of October")).toBe("6th of october");
	});

	it("keeps # and +, which tell languages apart", () => {
		expect(searchable("C#")).toBe("c#");
		expect(searchable("C++")).toBe("c++");
		expect(searchable("C")).toBe("c");
	});

	it("drops Arabic diacritics and tatweel", () => {
		expect(searchable("القَاهِرَة")).toBe(searchable("القاهرة"));
		expect(searchable("القـاهرة")).toBe(searchable("القاهرة"));
	});

	it("spells the Arabic letters written several ways one way", () => {
		expect(searchable("أسيوط")).toBe(searchable("اسيوط"));
		expect(searchable("الإسكندرية")).toBe(searchable("الاسكندريه"));
		expect(searchable("آمون")).toBe("امون");
		expect(searchable("ٱلقاهرة")).toBe(searchable("القاهره"));
		expect(searchable("بنى سويف")).toBe(searchable("بني سويف"));
		expect(searchable("مؤسسة")).toBe("موسسه");
		expect(searchable("مسائل")).toBe("مسايل");
	});
});

describe("isArabic", () => {
	it("tells Arabic text from other text", () => {
		expect(isArabic("مدينة نصر")).toBe(true);
		expect(isArabic("Nasr City مدينة")).toBe(true);
		expect(isArabic("Nasr City")).toBe(false);
	});
});

describe("applyEdits", () => {
	/** A brief's line, as an assessment's starts. */
	const brief = "Limit each client to 10 requests a second.";

	it("makes each edit in order, to the text the ones before it left", () => {
		expect(
			applyEdits(brief, [
				{ oldText: "10", newText: "20" },
				{ oldText: "20 requests", newText: "20 calls" },
				{ oldText: " a second", newText: "" },
			]),
		).toEqual({ applied: true, text: "Limit each client to 20 calls." });
	});

	it("keeps the new text as written, $& included", () => {
		expect(applyEdits("a-b", [{ oldText: "-", newText: "$&" }])).toEqual({
			applied: true,
			text: "a$&b",
		});
	});

	it("names the first edit whose old text is missing, and makes none after it", () => {
		expect(
			applyEdits(brief, [
				{ oldText: "10", newText: "20" },
				{ oldText: "10", newText: "30" },
				{ oldText: "a minute", newText: "an hour" },
			]),
		).toEqual({ applied: false, index: 1, reason: "not-found" });
	});

	it("refuses old text that occurs more than once, overlapping or empty", () => {
		expect(applyEdits("a b a", [{ oldText: "a", newText: "c" }])).toEqual({
			applied: false,
			index: 0,
			reason: "repeated",
		});
		expect(applyEdits("aaa", [{ oldText: "aa", newText: "b" }])).toMatchObject({
			reason: "repeated",
		});
		expect(applyEdits("abc", [{ oldText: "", newText: "x" }])).toMatchObject({
			reason: "repeated",
		});
	});

	it("replaces every occurrence with replaceAll, never overlapping", () => {
		expect(applyEdits("a b a", [{ oldText: "a", newText: "c", replaceAll: true }])).toEqual({
			applied: true,
			text: "c b c",
		});
		expect(applyEdits("aaa", [{ oldText: "aa", newText: "b", replaceAll: true }])).toEqual({
			applied: true,
			text: "ba",
		});
		expect(applyEdits("a-b-c", [{ oldText: "-", newText: "$&", replaceAll: true }])).toEqual({
			applied: true,
			text: "a$&b$&c",
		});
	});

	it("still needs the old text there, and not empty, with replaceAll", () => {
		expect(applyEdits(brief, [{ oldText: "minute", newText: "hour", replaceAll: true }])).toEqual({
			applied: false,
			index: 0,
			reason: "not-found",
		});
		expect(applyEdits("abc", [{ oldText: "", newText: "x", replaceAll: true }])).toMatchObject({
			reason: "repeated",
		});
	});
});
