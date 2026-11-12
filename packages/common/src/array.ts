import { times } from "remeda";

/**
 * The items in batches of `size`, in their order; the last batch holds what is left.
 *
 *   batch([1, 2, 3, 4, 5], 2) → [[1, 2], [3, 4], [5]]
 *   batch([], 2)              → []
 *
 * A size that is not a positive whole number throws: no batching makes sense of it.
 */
export function batch<T>(items: readonly T[], size: number): T[][] {
	if (!Number.isInteger(size) || size < 1)
		throw new Error(`A batch holds a positive whole number of items, not ${size}`);
	return times(Math.ceil(items.length / size), (index) =>
		items.slice(index * size, (index + 1) * size),
	);
}
