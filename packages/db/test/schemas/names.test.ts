import { newSkillId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { allNames, localName, typedName } from "@/schemas/names";
import { skillLabel } from "@/schemas/skills";

describe("localName", () => {
	it("reads a name in the language asked for, or else the one it has", () => {
		expect(localName({ ar: "القاهرة", en: "Cairo" }, "ar")).toBe("القاهرة");
		expect(localName({ ar: null, en: "React" }, "ar")).toBe("React");
		expect(localName({ ar: "مبنى ٧", en: null }, "en")).toBe("مبنى ٧");
	});

	it("throws for a name with no text, which the tables forbid", () => {
		expect(() => localName({ ar: null, en: null }, "en")).toThrow("A name has no text");
	});
});

describe("typedName", () => {
	it("keeps a name in the language it was typed in", () => {
		expect(typedName("مدينة نصر")).toEqual({ ar: "مدينة نصر", en: null });
		expect(typedName("Nasr City")).toEqual({ ar: null, en: "Nasr City" });
	});
});

describe("allNames", () => {
	it("lists every name and alias in both languages", () => {
		const entry = { name: { ar: null, en: "Go" }, aliases: { ar: ["جو"], en: ["Golang"] } };

		expect(allNames(entry)).toEqual(["Go", "جو", "Golang"]);
	});
});

describe("skillLabel", () => {
	it("keeps a technical skill's English name in Arabic", () => {
		const react = { id: newSkillId(), name: { ar: null, en: "React" }, iconUrl: null };

		expect(skillLabel(react, "ar")).toBe("React");
	});
});
