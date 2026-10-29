import { describe, expect, it } from "vitest";

import { type DiffLine, diffLines, hunksOf, textDiff } from "@/diff";

/** Ten numbered lines, "1" to "10", one text. */
const TEN = Array.from({ length: 10 }, (_, at) => String(at + 1)).join("\n");

/** The text of each line of a hunk, marked as a review shows it: " 3", "-5", "+five". */
function marked(lines: DiffLine[]): string[] {
	const marks = { same: " ", removed: "-", added: "+" };
	return lines.map((line) => `${marks[line.kind]}${line.text}`);
}

describe("diffLines", () => {
	it("keeps shared lines and marks the rest removed or added", () => {
		expect(marked(diffLines("a\nb\nc", "a\nB\nc"))).toEqual([" a", "-b", "+B", " c"]);
	});

	it("diffs a first text as every line added, and a cleared one as every line removed", () => {
		expect(marked(diffLines("", "a\n\nb"))).toEqual(["+a", "+", "+b"]);
		expect(marked(diffLines("a", ""))).toEqual(["-a"]);
	});

	it("has no change for the same text", () => {
		expect(marked(diffLines("a\nb", "a\nb"))).toEqual([" a", " b"]);
	});
});

describe("hunksOf", () => {
	it("shows a change with the two lines before and after it", () => {
		const hunks = hunksOf(diffLines(TEN, TEN.replace("5", "five")));
		expect(hunks.map(marked)).toEqual([[" 3", " 4", "-5", "+five", " 6", " 7"]]);
	});

	it("splits changes far apart into hunks, and joins near ones", () => {
		const apart = TEN.replace("2", "two").replace("9", "nine");
		expect(hunksOf(diffLines(TEN, apart)).map(marked)).toEqual([
			[" 1", "-2", "+two", " 3", " 4"],
			[" 7", " 8", "-9", "+nine", " 10"],
		]);
		const near = TEN.replace("4", "four").replace("7", "seven");
		expect(hunksOf(diffLines(TEN, near))).toHaveLength(1);
	});

	it("has no hunk for an unchanged text", () => {
		expect(hunksOf(diffLines(TEN, TEN))).toEqual([]);
	});
});

describe("textDiff", () => {
	it("is the hunks of the texts' lines", () => {
		expect(textDiff("Limit to 10 a second.", "Limit to 20 a second.")).toEqual([
			[
				{ kind: "removed", text: "Limit to 10 a second." },
				{ kind: "added", text: "Limit to 20 a second." },
			],
		]);
	});
});
