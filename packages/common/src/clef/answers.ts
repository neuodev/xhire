/** Reading what Clef answered to a question: each option's probability. */

import { entries, map, pipe, sortBy } from "remeda";

/** An option, and the probability Clef gave it. */
export type Option = { option: string; probability: number };

/**
 * An answer's options, likeliest first:
 *   { mid: 0.2, senior: 0.8 } → senior 0.8, then mid 0.2
 */
export function rankOptions(probabilities: Readonly<Record<string, number>>): Option[] {
	return pipe(
		probabilities,
		entries(),
		map(([option, probability]) => ({ option, probability })),
		sortBy([(option) => option.probability, "desc"]),
	);
}

/**
 * The option Clef gave the highest probability; null for a question it did not answer.
 *   { senior: 0.8, mid: 0.2 } → { option: "senior", probability: 0.8 };  {} or undefined → null
 */
export function bestOption(
	probabilities: Readonly<Record<string, number>> | undefined,
): Option | null {
	if (probabilities === undefined) return null;
	return rankOptions(probabilities).at(0) ?? null;
}
