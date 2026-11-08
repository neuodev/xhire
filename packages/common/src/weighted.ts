import { divideWhole, powerOfBase, type Q, type QUnit, requireSafe } from "@/math";

/**
 * Weighted sums and averages of scaled values, exact until the last step, where they round to the
 * nearest unit once. Works on anything carrying a weight:
 *
 *   weightedSum(points, stages, (stage) => stage.score);
 */

/** Anything that carries a weight, in any unit. */
type Weighted = { weight: Q<string> };

/**
 * The items' total and their weights' total, each weight at the scale of the finest one so they add up
 * exactly:
 *   80.00 weighing 0.30, 55.00 weighing 0.70 → sum 8,000 × 30 + 5,500 × 70 = 625,000; weights 100; scale 2
 */
function addUp<Unit extends string, Item extends Weighted>(
	items: readonly Item[],
	readValue: (item: Item) => Q<Unit>,
) {
	const scale = Math.max(0, ...items.map((item) => item.weight.scale));
	const sum = items.reduce(
		(total, item) => requireSafe(total + readValue(item).toUnits() * item.weight.unitsAt(scale)),
		0,
	);
	const weights = items.reduce((total, item) => requireSafe(total + item.weight.unitsAt(scale)), 0);
	return { scale, sum, weights };
}

/**
 * Each item's value by its weight, added up, in `unit`:
 *   0.30 × 80.00 + 0.70 × 55.00 = 62.50
 *   nothing → 0
 */
export function weightedSum<Unit extends string, Item extends Weighted>(
	unit: QUnit<Unit>,
	items: readonly Item[],
	readValue: (item: Item) => Q<Unit>,
): Q<Unit> {
	const total = addUp(items, readValue);
	return unit.fromUnits(
		divideWhole({
			numerator: total.sum,
			denominator: powerOfBase(total.scale),
			rounding: "nearest",
		}),
	);
}

/**
 * Each item's value by its weight, over the sum of the weights, in `unit`. Throws with no weight at all:
 *   100.00 weighing 20, 50.00 weighing 20 → 75.00
 */
export function weightedAverage<Unit extends string, Item extends Weighted>(
	unit: QUnit<Unit>,
	items: readonly Item[],
	readValue: (item: Item) => Q<Unit>,
): Q<Unit> {
	const total = addUp(items, readValue);
	return unit.fromUnits(
		divideWhole({ numerator: total.sum, denominator: total.weights, rounding: "nearest" }),
	);
}
