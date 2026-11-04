import type { CvReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import { type Analyzed, spentOn } from "@/analysis/analyzed";
import { promptKey } from "@/analysis/prompts";
import type { CvDocument } from "@/cv/document";
import { judgeCv } from "@/workflows/application/activities";

/**
 * Analyzing the candidate's CV, once read (readCv): Clef answers its questions against the
 * job. Nothing is scored: the report holds Clef's answers, and the request Clef took goes
 * beside it, to record what it cost.
 *
 *   a CV that cannot be read     → silence: unreadable
 *   a CV with no text (a scan)   → silence: empty
 *   otherwise                    → Clef's answers, and the key of the text it read
 */
export async function analyzeCv(
	{ applicationId, brief }: Applicant,
	document: CvDocument | null,
): Promise<Analyzed<CvReport>> {
	if (document === null) return silenced("unreadable");
	if (document.text.length === 0) return silenced("empty");
	// The workflow's clock, which replays the same: the gap question counts up to today.
	const judgement = await judgeCv({
		brief,
		document,
		now: Date.now(),
		prompt: promptKey(applicationId, "cv"),
	});
	const { answers, prompt } = judgement;
	return { report: { silence: null, answers, prompt }, spent: spentOn("cv", judgement) };
}

/** A CV with nothing to report, and nothing spent: one that does not open, or has no text. */
function silenced(silence: NonNullable<CvReport["silence"]>): Analyzed<CvReport> {
	return { report: { silence, answers: {}, prompt: null }, spent: [] };
}
