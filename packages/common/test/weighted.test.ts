import { describe, expect, it } from "vitest";

import { Q } from "@/math";
import { weightedAverage, weightedSum } from "@/weighted";

const money = Q.unit("money", 2);
const share = Q.unit("share", 2);
const fineShare = Q.unit("fine-share", 4);

describe("weightedSum", () => {
	it("adds each value by its weight", () => {
		const items = [
			{ amount: money(80), weight: share(0.3) },
			{ amount: money(55), weight: share(0.7) },
		];

		expect(weightedSum(money, items, (item) => item.amount).units).toBe(6_250);
	});

	it("rounds only at the end", () => {
		const items = [
			{ amount: money(0.01), weight: share(0.5) },
			{ amount: money(0.01), weight: share(0.5) },
		];

		expect(weightedSum(money, items, (item) => item.amount).units).toBe(1);
	});

	it("aligns weights of different scales", () => {
		const items = [
			{ amount: money(10), weight: share(0.5) },
			{ amount: money(10), weight: fineShare(0.5) },
		];

		expect(weightedSum(money, items, (item) => item.amount).units).toBe(1_000);
	});

	it("gives zero for a sum of nothing", () => {
		expect(weightedSum(money, [], () => money.zero).units).toBe(0);
	});
});

describe("weightedAverage", () => {
	it("divides by the sum of the weights", () => {
		const items = [
			{ amount: money(100), weight: share(20) },
			{ amount: money(50), weight: share(20) },
		];

		expect(weightedAverage(money, items, (item) => item.amount).units).toBe(7_500);
	});

	it("throws averaging nothing", () => {
		expect(() => weightedAverage(money, [], () => money.zero)).toThrow(RangeError);
	});
});
