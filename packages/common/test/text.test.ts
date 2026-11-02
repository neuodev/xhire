import { describe, expect, it } from "vitest";

import {
	applyEdits,
	isArabic,
	isSecret,
	kebab,
	numberLine,
	numberLines,
	orNull,
	searchable,
	splitLines,
	westernDigits,
} from "@/text";

describe("splitLines", () => {
	it("counts a last newline as ending the last line, not starting another", () => {
		expect(splitLines("a\nb\n")).toEqual(["a", "b"]);
	});

	it("reads a file with no last newline, and either newline", () => {
		expect(splitLines("a\r\nb")).toEqual(["a", "b"]);
	});

	it("keeps blank lines inside the text, as an editor numbers them", () => {
		expect(splitLines("a\n\nb\n")).toEqual(["a", "", "b"]);
	});

	it("gives an empty text no lines", () => {
		expect(splitLines("")).toEqual([]);
	});
});

describe("numberLines", () => {
	it("starts each line with its number from 1, costing 7 characters a line", () => {
		expect(numberLines("a\nb\n")).toBe("   1 | a\n   2 | b");
	});

	it("numbers an empty text with nothing", () => {
		expect(numberLines("")).toBe("");
	});

	it("numbers one line by itself, as a part of a file is shown", () => {
		expect(numberLine(42, "a")).toBe("  42 | a");
	});
});

describe("isSecret", () => {
	it("is a file that looks like a committed secret, not an example of one", () => {
		expect(isSecret("config/.env.production")).toBe(true);
		expect(isSecret("certs/server.pem")).toBe(true);
		expect(isSecret(".env.example")).toBe(false);
		expect(isSecret("src/env.ts")).toBe(false);
	});
});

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
				{ old: "10", new: "20" },
				{ old: "20 requests", new: "20 calls" },
				{ old: " a second", new: "" },
			]),
		).toEqual({ applied: true, text: "Limit each client to 20 calls." });
	});

	it("keeps the new text as written, $& included", () => {
		expect(applyEdits("a-b", [{ old: "-", new: "$&" }])).toEqual({
			applied: true,
			text: "a$&b",
		});
	});

	it("names the first edit whose old text is missing, and makes none after it", () => {
		expect(
			applyEdits(brief, [
				{ old: "10", new: "20" },
				{ old: "10", new: "30" },
				{ old: "a minute", new: "an hour" },
			]),
		).toEqual({ applied: false, index: 1, reason: "not-found" });
	});

	it("refuses old text that occurs more than once, overlapping or empty", () => {
		expect(applyEdits("a b a", [{ old: "a", new: "c" }])).toEqual({
			applied: false,
			index: 0,
			reason: "repeated",
		});
		expect(applyEdits("aaa", [{ old: "aa", new: "b" }])).toMatchObject({
			reason: "repeated",
		});
		expect(applyEdits("abc", [{ old: "", new: "x" }])).toMatchObject({
			reason: "repeated",
		});
	});

	it("replaces every occurrence with all, never overlapping", () => {
		expect(applyEdits("a b a", [{ old: "a", new: "c", all: true }])).toEqual({
			applied: true,
			text: "c b c",
		});
		expect(applyEdits("aaa", [{ old: "aa", new: "b", all: true }])).toEqual({
			applied: true,
			text: "ba",
		});
		expect(applyEdits("a-b-c", [{ old: "-", new: "$&", all: true }])).toEqual({
			applied: true,
			text: "a$&b$&c",
		});
	});

	it("still needs the old text there, and not empty, with all", () => {
		expect(applyEdits(brief, [{ old: "minute", new: "hour", all: true }])).toEqual({
			applied: false,
			index: 0,
			reason: "not-found",
		});
		expect(applyEdits("abc", [{ old: "", new: "x", all: true }])).toMatchObject({
			reason: "repeated",
		});
	});
});
