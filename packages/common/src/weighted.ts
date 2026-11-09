import { powerOfBase, type Q, type QUnit, requireSafe } from "@/math";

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
		(total, item) => requireSafe(total + readValue(item).units * item.weight.unitsAt(scale)),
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
	/**
	 * The sum is in the unit's scale and the weights' together, so its real value is the sum over both:
	 *   625,000 at scale 2 and 2 → 625,000 / (100 × 100) = 62.50
	 */
	return unit.ratio({
		part: total.sum,
		whole: requireSafe(powerOfBase(total.scale) * powerOfBase(unit.scale)),
		rounding: "nearest",
	});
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
	/**
	 * The weights' scale cancels between the sum and their total, leaving the unit's scale to divide out:
	 *   300,000 over weights 40, at scale 2 → 300,000 / (40 × 100) = 75.00
	 */
	return unit.ratio({
		part: total.sum,
		whole: requireSafe(total.weights * powerOfBase(unit.scale)),
		rounding: "nearest",
	});
}
