/** Ids for the tests that read what names a call's rows. */

import { asInterviewQuestionId, asSectionId } from "@xhire/common";

import type { CallIds } from "@/interview/shared";

/** The id a counter gives at this count, of any kind: 2 → 00000000-0000-4000-8000-000000000002. */
export function countedId(count: number): string {
	return `00000000-0000-4000-8000-${String(count).padStart(12, "0")}`;
}

/** What names a call's rows from one counter, in the order asked for, as a workflow's uuid4 does. */
export function buildCallIds(): CallIds {
	let next = 0;
	return {
		section: () => asSectionId(countedId(next++)),
		question: () => asInterviewQuestionId(countedId(next++)),
	};
}
