/** Who comes before and after an applicant in the list their application was opened from. */

import type { ApplicationId, Stage } from "@xhire/common";
import type { ApplicantTurn } from "@xhire/db/schemas";

/** An applicant's place in the list, from 1, and the applications on either side, if any. */
export type Neighbours = {
	/** The application above it; undefined for the first. */
	previous: ApplicationId | undefined;
	/** The application below it; undefined for the last. */
	next: ApplicationId | undefined;
	/** Its place in the list, from 1. */
	place: number;
	/** How many the list holds. */
	total: number;
};

/**
 * The applications top to bottom: stage by stage when the list is grouped (`stages`), else as read.
 *   [a at analysis, b at technical], [technical, analysis] → [b, a]
 *   [a at analysis, b at technical], null                  → [a, b]
 */
function idsInOrder(turns: readonly ApplicantTurn[], stages: readonly Stage[] | null) {
	if (stages === null) return turns.map((turn) => turn.id);
	return stages.flatMap((stage) =>
		turns.filter((turn) => turn.stage === stage).map((turn) => turn.id),
	);
}

/**
 * Where an application sits among the list's; null when it is not there, as when it no longer
 * matches the filters.
 *   [a, b, c], at b → previous a, next c, 2 of 3
 *   [a, b, c], at a → no previous, next b, 1 of 3
 *   [a, b], at z    → null
 */
export function neighboursOf(
	turns: readonly ApplicantTurn[],
	stages: readonly Stage[] | null,
	id: ApplicationId,
): Neighbours | null {
	/** The list top to bottom, and where this application sits in it. */
	const ids = idsInOrder(turns, stages);
	const index = ids.indexOf(id);
	if (index === -1) return null;

	/** The first has no previous by hand, as `at` counts -1 from the end: [a, b].at(-1) → b. */
	return {
		previous: index === 0 ? undefined : ids.at(index - 1),
		next: ids.at(index + 1),
		place: index + 1,
		total: ids.length,
	};
}
