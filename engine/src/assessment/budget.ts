import { CONTEXT_CHARACTERS } from "@/assessment/criteria";
import { QUESTIONS } from "@/assessment/questions";
import { stateOf } from "@/assessment/state";
import type { Submission } from "@/assessment/submission";

/**
 * What fits in the one request to Clef about a submission: its text and its questions together,
 * at most CONTEXT_CHARACTERS. Pure.
 */

/** A submission before its files are read: everything but them. */
export type Unread = Omit<Submission, "files" | "unread">;

/**
 * The characters left for the submission's files, once its text with none and its questions, as
 * they are sent, are in; pack.ts adds each file's own cost:
 *   a text of 30,000 and questions of 6,000 → 140,000 − 36,000 = 104,000
 */
export function fileCharacters(submission: Unread): number {
	const empty = { ...submission, files: [], unread: 0 };
	return (
		CONTEXT_CHARACTERS - stateOf(empty).length - JSON.stringify(QUESTIONS.render(empty)).length
	);
}
