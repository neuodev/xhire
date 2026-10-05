import { describe, expect, it } from "vitest";

import { isArabic, orNull, searchable } from "@/text";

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
