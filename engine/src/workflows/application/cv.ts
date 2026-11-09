import { storage } from "@xhire/common";
import type { CvReport } from "@xhire/db/schemas";

import type { Applicant } from "@/activities/application";
import { type AnalyzedSource, spentOn } from "@/analysis/analyzed";
import type { CvDocument } from "@/cv/document";
import { judgeCv } from "@/workflows/application/activities";

/**
 * Analyzing the candidate's CV, once read (readCv): Clef answers its questions against the
 * job. Nothing is scored: the report holds Clef's answers, and the request Clef took goes
 * beside it, to record what it cost.
 *
 *   a CV that cannot be read     → skipped: unreadable
 *   a CV with no text (a scan)   → skipped: empty
 *   otherwise                    → Clef's answers, and the key of the text it read
 */
export async function analyzeCv(
	{ applicationId, brief }: Applicant,
	document: CvDocument | null,
): Promise<AnalyzedSource<CvReport>> {
	if (document === null) return buildSkipped("unreadable");
	if (document.text.length === 0) return buildSkipped("empty");
	// The workflow's clock, which replays the same: the gap question counts up to today.
	const judgement = await judgeCv({
		brief,
		document,
		now: Date.now(),
		files: storage.applications.analysis.prompts.cv.files(applicationId),
	});
	const { answers, prompt } = judgement;
	return { report: { skipped: null, answers, prompt }, requests: spentOn("cv", judgement) };
}

/** A CV with nothing to report, and nothing spent: one that does not open, or has no text. */
function buildSkipped(skipped: NonNullable<CvReport["skipped"]>): AnalyzedSource<CvReport> {
	return { report: { skipped, answers: {}, prompt: null }, requests: [] };
}
