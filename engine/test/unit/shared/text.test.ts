import { describe, expect, it } from "vitest";

import { truncateNullable, truncateText } from "@/shared/text";

describe("truncateText", () => {
	it("keeps a short text, and truncates a long one with an ellipsis", () => {
		expect(truncateText({ text: "abc", max: 4 })).toBe("abc");
		expect(truncateText({ text: "abcdef", max: 4 })).toBe("abc…");
	});
});

describe("truncateNullable", () => {
	it("truncates a text, and keeps none as none", () => {
		expect(truncateNullable({ text: "abcdef", max: 4 })).toBe("abc…");
		expect(truncateNullable({ text: null, max: 4 })).toBeNull();
	});
});
