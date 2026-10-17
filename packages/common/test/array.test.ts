import { describe, expect, it } from "vitest";

import { batch } from "@/array";

describe("batch", () => {
	it("cuts the items into batches of the size, in their order, the rest in the last", () => {
		expect(batch([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
		expect(batch([1, 2, 3, 4], 2)).toEqual([
			[1, 2],
			[3, 4],
		]);
	});

	it("keeps fewer items than the size in one batch, and no items in none", () => {
		expect(batch(["a"], 16)).toEqual([["a"]]);
		expect(batch([], 16)).toEqual([]);
	});

	it("refuses a size that is not a positive whole number", () => {
		expect(() => batch([1], 0)).toThrow(/positive whole number of items, not 0/);
		expect(() => batch([1], 1.5)).toThrow(/not 1.5/);
	});
});
