/**
 * Work done one item after another, where remeda has nothing for promises: each item's task starts
 * once the one before it is done, for work that must keep its order (git commits, lines printed
 * per file) or that would otherwise hold too many files open at once.
 */

/**
 * Runs the task on each item, one after another; their results, in the items' order. A failure
 * stops the rest and is thrown:
 *   await mapInSequence(["a", "b"], async (slug) => slug.length) → [1, 1], b's task started after a's
 */
export async function mapInSequence<T, R>(
	items: readonly T[],
	task: (item: T) => Promise<R>,
): Promise<R[]> {
	const results: R[] = [];
	for (const item of items) results.push(await task(item));
	return results;
}
