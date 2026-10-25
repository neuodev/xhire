import { describe, expect, it } from "vitest";

import { piecesOf, runsIn } from "@/editor/shifted";

describe("piecesOf", () => {
	it("splits a text into its plain parts and its raised and lowered runs", () => {
		expect(piecesOf("-2³¹ <= xᵢⱼ")).toEqual([
			"-2",
			{ tag: "sup", plain: "31" },
			" <= x",
			{ tag: "sub", plain: "ij" },
		]);
	});

	it("keeps a text without runs whole, and leaves out the empty parts around a run", () => {
		expect(piecesOf("nums.length")).toEqual(["nums.length"]);
		expect(piecesOf("ⁿ")).toEqual([{ tag: "sup", plain: "n" }]);
	});

	it("parts a raised run from a lowered one beside it", () => {
		expect(piecesOf("x²₁")).toEqual(["x", { tag: "sup", plain: "2" }, { tag: "sub", plain: "1" }]);
	});
});

describe("runsIn", () => {
	it("finds each run, where it starts and ends", () => {
		expect(runsIn("10⁵ + xᵢ")).toEqual([
			{ tag: "sup", plain: "5", from: 2, to: 3 },
			{ tag: "sub", plain: "i", from: 7, to: 8 },
		]);
	});

	it("finds none in plain text", () => {
		expect(runsIn("1 <= n")).toEqual([]);
	});
});
