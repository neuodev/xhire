import { prompt, render, section } from "@xhire/common";
import { MAX_CV_CHARACTERS } from "@/cv/criteria";
import type { CvDocument } from "@/cv/document";
import { buildJobValues, type JobBrief, jobSection } from "@/shared/job";
import { truncateText } from "@/shared/text";

/**
 * The text Clef reads about a CV (its "state"): the job, then the CV's text as extracted from
 * its PDF, with today's date, which the gap question counts up to. The CV is cut at
 * MAX_CV_CHARACTERS, which keeps it well inside Clef's 64K-token context.
 */

/** The date part of an ISO timestamp: "2026-10-16" of "2026-10-16T09:30:00.000Z". */
const ISO_DATE_LENGTH = "2026-10-16".length;

const cv = section({
	id: "cv",
	title: "Candidate's CV",
	body: `
		Today's date: {today}

		The text of the CV the candidate applied with, as read from its PDF: its layout is lost,
		and columns may run into each other.

		{text}
	`,
	variables: { today: render.string(), text: render.string() },
});

/** The text, which cv/questions.ts's questions are about. */
export const cvPrompt = prompt(jobSection, cv);

/**
 *   renderCvState({ brief, document, now }) →
 *     # Job
 *     The job the candidate applied to. Role: Backend Engineer …
 *     # Candidate's CV
 *     Today's date: 2026-10-16 …
 */
export function renderCvState({
	brief,
	document,
	now,
}: {
	brief: JobBrief;
	document: CvDocument;
	/** Today, in ms since the epoch: the workflow's clock. */
	now: number;
}): string {
	return cvPrompt.render({
		...buildJobValues(brief),
		today: new Date(now).toISOString().slice(0, ISO_DATE_LENGTH),
		text: truncateText({ text: document.text, max: MAX_CV_CHARACTERS }),
	});
}
