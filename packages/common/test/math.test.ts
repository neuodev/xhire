import { describe, expect, it } from "vitest";

import { COUNT, COUNT_SCALE, divideWhole, MAX_SCALE, Q, requireSafe, type Units } from "@/math";

const money = Q.unit("money", 2);
const fine = Q.unit("fine", 4);
const items = Q.unit("items", 0);

describe("a unit", () => {
	it.each([-1, 1.5, MAX_SCALE + 1])("refuses a scale of %d", (scale) => {
		expect(() => Q.unit("bad", scale)).toThrow(RangeError);
	});

	it("has a zero and its scale", () => {
		expect(money.zero.units).toBe(0);
		expect(money.scale).toBe(2);
	});
});

describe("making a value", () => {
	it("takes the real value, to the nearest unit", () => {
		expect(money(100).units).toBe(10_000);
		expect(money(87.55).units).toBe(8_755);
		expect(money(0.7).units).toBe(70);
	});

	it("takes the stored whole number", () => {
		expect(money.of(money(87.5).units)).toMatchObject({ units: 8_750, scale: 2, unit: "money" });
	});

	it("makes a ratio in the rounding asked", () => {
		expect(money.ratio({ part: 2, whole: 11, rounding: "nearest" }).units).toBe(18);
		expect(money.ratio({ part: 2, whole: 11, rounding: "up" }).units).toBe(19);
	});

	it.each([1.5, Number.MAX_SAFE_INTEGER + 2, Number.NaN, Number.POSITIVE_INFINITY])(
		"refuses units of %d",
		(units) => {
			expect(() => requireSafe(units)).toThrow(RangeError);
		},
	);

	it.each([Number.MAX_SAFE_INTEGER, Number.NaN, Number.POSITIVE_INFINITY])(
		"refuses a real value of %d",
		(value) => {
			expect(() => money(value)).toThrow(RangeError);
		},
	);
});

describe("the two kinds of number", () => {
	it("goes to the typed number and back", () => {
		const value = money(87.5);

		expect(money.of(value.units)).toEqual(value);
	});

	it("will not take a plain number for a typed one, at compile time", () => {
		// @ts-expect-error a plain number is not a value of a unit
		const plain: Units<"money"> = 5;

		expect(plain).toBe(5);
	});
});

describe("adding and subtracting", () => {
	it("is exact", () => {
		expect(money(0.1).plus(money(0.2)).units).toBe(30);
		expect(money(0.5).minus(money(0.75)).units).toBe(-25);
	});

	it("leaves the values it was given alone", () => {
		const value = money(1);

		value.plus(money(1));

		expect(value).toEqual(money(1));
	});

	it("throws past the safe whole numbers", () => {
		const largest = items(Number.MAX_SAFE_INTEGER);

		expect(() => largest.plus(items(1))).toThrow(RangeError);
		expect(() => items(Number.MIN_SAFE_INTEGER).minus(items(1))).toThrow(RangeError);
	});

	it("will not mix units", () => {
		// @ts-expect-error a value of one unit cannot be added to another
		expect(() => money(1).plus(fine(1))).toThrow(RangeError);
	});

	it("will not mix scales of one unit name", () => {
		const other = Q.unit("money", 3);

		expect(() => money(1).plus(other(1))).toThrow(RangeError);
	});
});

describe("multiplying", () => {
	it("keeps its own unit and scale", () => {
		expect(fine(10).times(money(0.7)).times(money(0.5))).toEqual(fine(3.5));
	});

	it("rounds as asked", () => {
		const value = money(12.55);

		expect(value.times(money(0.5)).units).toBe(628);
		expect(value.times(money(0.5), "down").units).toBe(627);
	});

	it("never gives -0", () => {
		expect(items(0).times(items(-1)).units).toBe(0);
	});

	it("throws past the safe whole numbers", () => {
		expect(() => items(Number.MAX_SAFE_INTEGER).times(items(2))).toThrow(RangeError);
	});
});

describe("dividing", () => {
	it("cancels its own unit into a count", () => {
		expect(money(5_000).div(money(776)).roundDown()).toMatchObject({
			unit: COUNT,
			scale: COUNT_SCALE,
			units: 60_000,
		});
	});

	it("keeps its unit when divided by another", () => {
		expect(fine(10).div(money(0.7)).roundUp()).toEqual(fine(15));
	});

	it("rounds to the nearest", () => {
		expect(items(13).div(items(2)).roundNearest().toNumber()).toBe(7);
	});

	it("is exact when the answer is whole", () => {
		expect(fine(21).div(fine(0.35)).roundUp().toNumber()).toBe(60);
	});

	it("throws when dividing by zero", () => {
		expect(() => items(1).div(money.zero)).toThrow(RangeError);
	});
});

describe("dividing into another unit", () => {
	it("rounds to that unit's decimals", () => {
		expect(money(55.65).div(money(220)).to(money).roundUp()).toEqual(money(0.26));
		expect(money(55.65).div(money(220)).to(money).roundDown()).toEqual(money(0.25));
	});

	it("rounds to the nearest", () => {
		expect(items(90).div(items(60)).to(fine).roundNearest()).toEqual(fine(1.5));
	});

	it("keeps the sign", () => {
		expect(money(-1).div(money(8)).to(fine).roundNearest()).toEqual(fine(-0.125));
	});
});

describe("dividing and keeping the decimals", () => {
	it("stays in its unit, to the nearest", () => {
		expect(money(100).over(fine(3))).toEqual(money(33.33));
	});

	it("rounds as asked", () => {
		expect(money(100).over(fine(3), "up")).toEqual(money(33.34));
	});

	it("throws when dividing by zero", () => {
		expect(() => money(1).over(fine.zero)).toThrow(RangeError);
	});
});

describe("dividing whole numbers", () => {
	it.each([
		{ numerator: 7, denominator: 2, rounding: "up", result: 4 },
		{ numerator: 7, denominator: 2, rounding: "down", result: 3 },
		{ numerator: 7, denominator: 2, rounding: "nearest", result: 4 },
		{ numerator: 6, denominator: 5, rounding: "nearest", result: 1 },
		{ numerator: 8, denominator: 2, rounding: "up", result: 4 },
		{ numerator: -7, denominator: 2, rounding: "up", result: -3 },
		{ numerator: -7, denominator: 2, rounding: "down", result: -4 },
		{ numerator: 7, denominator: -2, rounding: "down", result: -4 },
		{ numerator: -7, denominator: -2, rounding: "down", result: 3 },
	] as const)("$numerator / $denominator, $rounding is $result", ({ result, ...input }) => {
		expect(divideWhole(input)).toBe(result);
	});

	it("throws when dividing by zero", () => {
		expect(() => divideWhole({ numerator: 1, denominator: 0, rounding: "up" })).toThrow(RangeError);
	});
});

describe("rounding to a whole number", () => {
	it("keeps its unit", () => {
		expect(money(1.65).roundUp()).toEqual(money(2));
		expect(money(1.65).roundDown()).toEqual(money(1));
		expect(money(1.5).roundNearest()).toEqual(money(2));
		expect(money(2).roundUp()).toEqual(money(2));
	});
});

describe("comparing", () => {
	const low = money(-2);
	const high = money(3);

	it("says which is larger", () => {
		expect(low.com(high)).toBe(-1);
		expect(high.com(low)).toBe(1);
		expect(high.com(high)).toBe(0);
	});

	it("answers each comparison", () => {
		expect(low.lt(high)).toBe(true);
		expect(high.lt(high)).toBe(false);
		expect(high.lte(high)).toBe(true);
		expect(high.gt(low)).toBe(true);
		expect(high.gt(high)).toBe(false);
		expect(high.gte(high)).toBe(true);
		expect(high.eq(high)).toBe(true);
		expect(high.eq(low)).toBe(false);
	});

	it("knows zero and negatives", () => {
		expect(money.zero.isZero()).toBe(true);
		expect(money(1).isZero()).toBe(false);
		expect(low.isNegative()).toBe(true);
		expect(high.isNegative()).toBe(false);
	});

	it("finds the largest, the smallest and the sum", () => {
		expect(Q.max(low, high)).toBe(high);
		expect(Q.max(high, low)).toBe(high);
		expect(Q.min(low, high)).toBe(low);
		expect(Q.min(high, low)).toBe(low);
		expect(Q.sum(money(1), money(2), money(3))).toEqual(money(6));
		expect(Q.sum(money(1))).toEqual(money(1));
	});
});

describe("a schema", () => {
	const schema = money.schema({ min: money.zero, max: money(100) });

	it("takes a typed whole number in range", () => {
		expect(schema.parse(8_750)).toBe(8_750);
	});

	it.each([10_001, -1, 87.5, "8750"])("refuses %s", (value) => {
		expect(schema.safeParse(value).success).toBe(false);
	});
});

describe("showing a value", () => {
	it("gives the real value as a number", () => {
		expect(money(87.5).toNumber()).toBe(87.5);
	});

	it("gives the real value as text, with only the decimals it has", () => {
		expect(money(87.5).toString()).toBe("87.5");
		expect(money(80).toString()).toBe("80");
	});

	it.each([
		{ value: 87.55, places: 1, text: "87.6" },
		{ value: 80, places: 1, text: "80.0" },
		{ value: 80, places: 3, text: "80.000" },
		{ value: -0.05, places: 2, text: "-0.05" },
		{ value: 5.5, places: 0, text: "6" },
		{ value: -5.5, places: 0, text: "-5" },
	])("$value to $places places is $text", ({ value, places, text }) => {
		expect(money(value).toFixed(places)).toBe(text);
	});

	it("rounds as asked", () => {
		expect(money(87.55).toFixed(1, "down")).toBe("87.5");
	});
});
