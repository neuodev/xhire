import { describe, expect, it } from "vitest";

import { numberLines, splitLines } from "@/interview/technical/source";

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
});
