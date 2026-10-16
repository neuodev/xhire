import type { CvReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import type { CvDocument } from "@/cv/document";
import { judgeCv } from "@/workflows/application/activities";

/**
 * Screening the candidate's CV, once read (readCv): Clef answers its questions against the
 * job. Nothing is scored: the report holds Clef's answers.
 *
 *   a CV that cannot be read     → silence: unreadable
 *   a CV with no text (a scan)   → silence: empty
 *   otherwise                    → Clef's answers, and the text it read
 */
export async function screenCv(
	{ brief }: Applicant,
	document: CvDocument | null,
): Promise<CvReport> {
	if (document === null) return silenced("unreadable");
	if (document.text.length === 0) return silenced("empty");
	// The workflow's clock, which replays the same: the gap question counts up to today.
	const { answers, read } = await judgeCv({ brief, document, now: Date.now() });
	return { silence: null, answers, read };
}

/** A CV with nothing to report: one that does not open, or has no text. */
function silenced(silence: NonNullable<CvReport["silence"]>): CvReport {
	return { silence, answers: {}, read: "" };
}
