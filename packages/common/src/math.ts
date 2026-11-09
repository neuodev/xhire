import { z } from "zod";

/**
 * Safe decimal math on whole numbers, in the manner of bignumber.js: values are immutable, and every
 * operation gives a new one. A unit is made once with its name and scale, the number of decimal places it
 * keeps, so nothing is ever a floating-point decimal (0.1 + 0.2 ≠ 0.3). Numbers come in two kinds:
 *
 *   Units<"egp">   just typed: a plain whole number, how a value is stored and passed around
 *   Q<"egp">       with the math on it, only while calculating
 *
 *   const egp = Q.unit("egp", 2);
 *   const funds: Egp = egp(5_000).units;                 // a typed whole number: 500,000
 *   egp.of(funds).div(egp(776)).roundDown().toNumber();  // calculates: 6
 *
 * Each unit is its own type, so points cannot be added to a percent. `times` and `div` cross units, and
 * dividing a unit by itself cancels it into a count. Every operation throws rather than lose precision past
 * the safe whole numbers.
 */

/** How a result that does not fit its scale is rounded: "nearest" takes a half upwards. */
export type Rounding = "up" | "down" | "nearest";

/** A number that is just typed: the whole number stored or sent. At scale 2, 8,750 is 87.50. */
export type Units<Unit extends string> = number & z.core.$brand<Unit>;

/** The base of a scale: each decimal place is a power of 10. */
const BASE = 10;

/** The most decimal places, as 10 to any higher power leaves little room for the units themselves. */
export const MAX_SCALE = 15;

/** The unit a division of a unit by itself gives, as the unit cancels: 5,000 EGP / 776 EGP is 6. */
export const COUNT = "count";

/** The decimal places a count keeps, as one only expected can be part of a whole: 10 × 70% × 50% is 3.5. */
export const COUNT_SCALE = 4;

/**
 * Whether a remainder rounds the result up, given a divisor above 0. Compared without doubling, so a
 * large remainder cannot overflow:
 *   nearest: remainder 5 of 10 → up;  4 of 10 → down
 */
const ROUNDS_UP: Record<Rounding, (remainder: number, divisor: number) => boolean> = {
	up: (remainder) => remainder > 0,
	down: () => false,
	nearest: (remainder, divisor) => remainder >= divisor - remainder,
};

/** Gives the value if it is a safe whole number, and throws otherwise. -0 becomes 0. */
export function requireSafe(value: number): number {
	if (!Number.isSafeInteger(value)) throw new RangeError(`${value} is not a safe whole number`);
	return value === 0 ? 0 : value;
}

/** Marks a safe whole number as just typed. */
function assertUnits<Unit extends string>(value: number): asserts value is Units<Unit> {
	requireSafe(value);
}

/** 10 to this power, exactly, as it never passes MAX_SCALE: 3 → 1,000. */
export function powerOfBase(exponent: number): number {
	return BASE ** exponent;
}

/**
 * Divides whole numbers exactly, with no floating-point step, and rounds:
 *   7 / 2, nearest   → 4
 *   7 / 2, down      → 3
 *   -7 / 2, up       → -3
 *   7 / 0            → throws
 */
export function divideWhole({
	numerator,
	denominator,
	rounding,
}: {
	numerator: number;
	denominator: number;
	rounding: Rounding;
}): number {
	if (denominator === 0) throw new RangeError("Cannot divide by zero");

	/** A divisor above 0 keeps the rounding rules simple: -7 / -2 is worked out as 7 / 2. */
	const sign = denominator < 0 ? -1 : 1;
	const dividend = numerator * sign;
	const divisor = denominator * sign;

	/** The remainder from 0 up to the divisor, so the quotient is rounded down: -7 / 2 → -4, remainder 1. */
	const leftover = dividend % divisor;
	const remainder = leftover < 0 ? leftover + divisor : leftover;
	const quotient = requireSafe(dividend - remainder) / divisor;

	return requireSafe(ROUNDS_UP[rounding](remainder, divisor) ? quotient + 1 : quotient);
}

/** A division not yet rounded: exact until you say which way to a whole number of its result's unit. */
class Quotient<Result extends string> {
	/** The top of the division, in whole numbers. */
	private readonly numerator: number;
	/** The bottom of the division, in whole numbers. */
	private readonly denominator: number;
	/** Makes the result from the whole number it rounds to. */
	private readonly makeResult: (whole: number) => Q<Result>;

	constructor({
		numerator,
		denominator,
		makeResult,
	}: {
		numerator: number;
		denominator: number;
		makeResult: (whole: number) => Q<Result>;
	}) {
		this.numerator = numerator;
		this.denominator = denominator;
		this.makeResult = makeResult;
	}

	/**
	 * The same division, to be rounded to the decimals of another unit instead of a whole number:
	 *   egp(55.65).div(egp(220)).to(hundredths).roundUp()   → hundredths 0.26 (55.65 / 220 = 0.2529…)
	 *   count(90).div(count(60)).to(hours).roundNearest()   → hours 1.5
	 */
	to<Target extends string>(unit: QUnit<Target>): Quotient<Target> {
		return new Quotient<Target>({
			numerator: requireSafe(this.numerator * powerOfBase(unit.scale)),
			denominator: this.denominator,
			makeResult: (whole) => {
				assertUnits<Target>(whole);
				return unit.of(whole);
			},
		});
	}

	/** Rounded up to a whole number: 14.29 → 15. */
	roundUp(): Q<Result> {
		return this.round("up");
	}

	/** Rounded down to a whole number: 6.44 → 6. */
	roundDown(): Q<Result> {
		return this.round("down");
	}

	/** Rounded to the nearest whole number: 6.5 → 7. */
	roundNearest(): Q<Result> {
		return this.round("nearest");
	}

	/** The result in this rounding. */
	private round(rounding: Rounding): Q<Result> {
		return this.makeResult(
			divideWhole({ numerator: this.numerator, denominator: this.denominator, rounding }),
		);
	}
}

/** A value of one unit, typed and with the math on it. Immutable. See the file's overview. */
export class Q<Unit extends string> {
	/** The unit's name. */
	readonly unit: Unit;
	/** The decimal places the units stand for: 2 for 87.50. */
	readonly scale: number;
	/** The typed whole number, to store or pass on: 8,750 for 87.50. */
	readonly units: Units<Unit>;

	private constructor({ unit, scale, units }: { unit: Unit; scale: number; units: number }) {
		const safe = requireSafe(units);
		assertUnits<Unit>(safe);
		this.unit = unit;
		this.scale = scale;
		this.units = safe;
	}

	/**
	 * Makes a unit keeping this many decimal places. Calling it makes a value from the real value, to the
	 * nearest unit. Throws on a scale from outside 0 to MAX_SCALE:
	 *   const points = Q.unit("points", 2);
	 *   points(87.55) → 8,755 units
	 */
	static unit<Unit extends string>(unit: Unit, scale: number): QUnit<Unit> {
		if (!Number.isInteger(scale) || scale < 0 || scale > MAX_SCALE)
			throw new RangeError(`${scale} is not a scale from 0 to ${MAX_SCALE}`);

		const fromUnits = (units: number) => new Q<Unit>({ unit, scale, units });

		/** The one place a floating-point number comes in. */
		const fromValue = (value: number) => fromUnits(Math.round(value * powerOfBase(scale)));

		return Object.assign(fromValue, {
			scale,
			zero: fromUnits(0),
			of: fromUnits,
			ratio: ({ part, whole, rounding }: { part: number; whole: number; rounding: Rounding }) =>
				fromUnits(
					divideWhole({
						numerator: requireSafe(part * powerOfBase(scale)),
						denominator: whole,
						rounding,
					}),
				),
			schema: ({ min, max }: { min: Q<Unit>; max: Q<Unit> }) =>
				z.custom<Units<Unit>>(
					(value) =>
						typeof value === "number" &&
						Number.isSafeInteger(value) &&
						value >= min.units &&
						value <= max.units,
				),
		});
	}

	/** The largest of the values: Q.max(count(-2), count(0)) → count(0). */
	static max<Unit extends string>(first: Q<Unit>, ...rest: readonly Q<Unit>[]): Q<Unit> {
		return rest.reduce((largest, value) => (value.com(largest) > 0 ? value : largest), first);
	}

	/** The smallest of the values: Q.min(points(3), points(1)) → points(1). */
	static min<Unit extends string>(first: Q<Unit>, ...rest: readonly Q<Unit>[]): Q<Unit> {
		return rest.reduce((least, value) => (value.com(least) < 0 ? value : least), first);
	}

	/** The values added up: Q.sum(points(20), points(7)) → points(27). */
	static sum<Unit extends string>(first: Q<Unit>, ...rest: readonly Q<Unit>[]): Q<Unit> {
		return rest.reduce((total, value) => total.plus(value), first);
	}

	/** Throws on a value of another unit or scale, which the compiler cannot always see. */
	private requireSameUnit(other: Q<Unit>): void {
		if (other.unit !== this.unit || other.scale !== this.scale)
			throw new RangeError(`Cannot combine ${this.unit} and ${other.unit}`);
	}

	/** A value of this unit from whole units. */
	private withUnits(units: number): Q<Unit> {
		return new Q<Unit>({ unit: this.unit, scale: this.scale, units });
	}

	/** This value's units at a scale at least its own: 0.70 at scale 3 → 700. */
	unitsAt(scale: number): number {
		return requireSafe(this.units * powerOfBase(scale - this.scale));
	}

	/** Adds: 0.50 + 0.25 → 0.75. */
	plus(other: Q<Unit>): Q<Unit> {
		this.requireSameUnit(other);
		return this.withUnits(this.units + other.units);
	}

	/** Subtracts: 0.50 - 0.75 → -0.25. */
	minus(other: Q<Unit>): Q<Unit> {
		this.requireSameUnit(other);
		return this.withUnits(this.units - other.units);
	}

	/**
	 * Multiplies by a factor of any unit, keeping this value's unit, to the nearest unit unless asked
	 * otherwise: count(10).times(percent(0.7)) → count(7)
	 */
	times(factor: Q<string>, rounding: Rounding = "nearest"): Q<Unit> {
		return this.withUnits(
			divideWhole({
				numerator: requireSafe(this.units * factor.units),
				denominator: powerOfBase(factor.scale),
				rounding,
			}),
		);
	}

	/**
	 * Divides, exactly, to be rounded next. By its own unit the unit cancels into a count; by another it
	 * stays this unit. Throws when dividing by zero:
	 *   egp(5,000).div(egp(776)).roundDown()         → count 6
	 *   count(10).div(percent(0.7)).roundUp()        → count(15)
	 */
	div(divisor: Q<Unit>): Quotient<typeof COUNT>;
	div(divisor: Q<string>): Quotient<Unit>;
	div(divisor: Q<string>): Quotient<string> {
		if (divisor.isZero()) throw new RangeError("Cannot divide by zero");
		const cancels = divisor.unit === this.unit;
		return new Quotient<string>({
			numerator: requireSafe(this.units * powerOfBase(divisor.scale)),
			denominator: requireSafe(divisor.units * powerOfBase(this.scale)),
			makeResult: (whole) => {
				if (cancels)
					return new Q<string>({
						unit: COUNT,
						scale: COUNT_SCALE,
						units: requireSafe(whole * powerOfBase(COUNT_SCALE)),
					});
				return new Q<string>({
					unit: this.unit,
					scale: this.scale,
					units: requireSafe(whole * powerOfBase(this.scale)),
				});
			},
		});
	}

	/**
	 * Divides and keeps the decimals, where `div` gives a whole number. The answer is in this value's
	 * unit and is rounded to its scale, to the nearest unless asked otherwise. Throws when dividing by
	 * zero:
	 *   egp(100).div(count(3)).roundDown()   → egp 33.00
	 *   egp(100).over(count(3))              → egp 33.33
	 *   egp(100).over(count(3), "up")        → egp 33.34
	 *
	 * The divisor's whole number is its real value times 10 to its scale, so the top is multiplied by
	 * the same, and the two cancel:
	 *   egp(100) is 10,000 units, count(3) at scale 4 is 30,000 units
	 *   (10,000 × 10,000) / 30,000 = 3,333.33… → 3,333 units → 33.33 EGP
	 */
	over(divisor: Q<string>, rounding: Rounding = "nearest"): Q<Unit> {
		return this.withUnits(
			divideWhole({
				numerator: requireSafe(this.units * powerOfBase(divisor.scale)),
				denominator: divisor.units,
				rounding,
			}),
		);
	}

	/** This value at a whole number of its unit, in the rounding asked. */
	private toWhole(rounding: Rounding): Q<Unit> {
		const whole = divideWhole({
			numerator: this.units,
			denominator: powerOfBase(this.scale),
			rounding,
		});
		return this.withUnits(requireSafe(whole * powerOfBase(this.scale)));
	}

	/** Rounded up to a whole number of this unit: 1.65 → 2. */
	roundUp(): Q<Unit> {
		return this.toWhole("up");
	}

	/** Rounded down to a whole number of this unit: 1.65 → 1. */
	roundDown(): Q<Unit> {
		return this.toWhole("down");
	}

	/** Rounded to the nearest whole number of this unit: 1.5 → 2. */
	roundNearest(): Q<Unit> {
		return this.toWhole("nearest");
	}

	/** -1 when this is smaller, 1 when larger, 0 when equal. */
	com(other: Q<Unit>): -1 | 0 | 1 {
		this.requireSameUnit(other);
		if (this.units === other.units) return 0;
		return this.units < other.units ? -1 : 1;
	}

	/** Whether this equals `other`. */
	eq(other: Q<Unit>): boolean {
		return this.com(other) === 0;
	}

	/** Whether this is smaller than `other`: 0.39 is less than 0.40. */
	lt(other: Q<Unit>): boolean {
		return this.com(other) < 0;
	}

	/** Whether this is smaller than or equal to `other`. */
	lte(other: Q<Unit>): boolean {
		return this.com(other) <= 0;
	}

	/** Whether this is larger than `other`. */
	gt(other: Q<Unit>): boolean {
		return this.com(other) > 0;
	}

	/** Whether this is larger than or equal to `other`. */
	gte(other: Q<Unit>): boolean {
		return this.com(other) >= 0;
	}

	/** Whether this is zero. */
	isZero(): boolean {
		return this.units === 0;
	}

	/** Whether this is below zero. */
	isNegative(): boolean {
		return this.units < 0;
	}

	/** The real value as an ordinary number, to show it. Not for further math: 8,750 units → 87.5. */
	toNumber(): number {
		return this.units / powerOfBase(this.scale);
	}

	/** The real value as text, with only the decimals it has: 8,750 units → "87.5". */
	toString(): string {
		return String(this.toNumber());
	}

	/**
	 * The real value as text with exactly these decimal places, worked out in whole numbers:
	 *   87.55, 1 place → "87.6";  80, 1 place → "80.0";  -0.05, 2 places → "-0.05";  5.5, 0 places → "6"
	 */
	toFixed(places: number, rounding: Rounding = "nearest"): string {
		const shift = this.scale - places;
		const units = divideWhole({
			numerator: requireSafe(this.units * powerOfBase(Math.max(0, -shift))),
			denominator: powerOfBase(Math.max(0, shift)),
			rounding,
		});
		const digits = String(Math.abs(units)).padStart(places + 1, "0");
		const sign = units < 0 ? "-" : "";
		if (places === 0) return `${sign}${digits}`;
		return `${sign}${digits.slice(0, -places)}.${digits.slice(-places)}`;
	}
}

/** A unit: call it with a real value to make a value of it. */
export type QUnit<Unit extends string> = ((value: number) => Q<Unit>) & {
	/** The decimal places this unit keeps. */
	scale: number;
	/** Zero of this unit. */
	zero: Q<Unit>;
	/** A value from its stored whole number, of this unit only: at scale 2, 70 is 0.70. */
	of(units: Units<Unit>): Q<Unit>;
	/** How much a part is of a whole, in the rounding asked: at scale 2, 2 of 11, nearest → 0.18. */
	ratio(input: { part: number; whole: number; rounding: Rounding }): Q<Unit>;
	/**
	 * A zod schema for a typed whole number of this unit, refusing what is out of range:
	 *   points.schema({ min: points.zero, max: points(100) })
	 *   8,750 → accepted;  10,001 → refused
	 */
	schema(range: { min: Q<Unit>; max: Q<Unit> }): z.ZodCustom<Units<Unit>, Units<Unit>>;
};
