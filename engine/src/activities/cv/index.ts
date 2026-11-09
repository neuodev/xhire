import { ApplicationFailure } from "@temporalio/activity";
import type { ClefFiles } from "@xhire/common";
import { readPdf } from "@/activities/cv/pdf";
import { getObject } from "@/clients/r2";
import type { CvDocument } from "@/cv/document";
import { cvQuestions } from "@/cv/questions";
import { renderCvState } from "@/cv/state";
import type { JobBrief } from "@/shared/job";
import { type Judgement, judge } from "@/shared/judge";

/**
 * The CV activities: fetching the CV the candidate applied with from the bucket, reading its
 * PDF, and asking Clef about it.
 */

/**
 * Fetches the CV's PDF from the bucket by its key, then reads its text, page count, size and
 * info (activities/cv/pdf.ts). Null when the PDF cannot be read: broken, or locked with a
 * password. Uploading refuses such a PDF (web's checkCv), so only a CV uploaded before that
 * check can be one. A key the bucket does not hold fails without retry: fetching again finds
 * nothing more.
 *
 * One activity, not two: the PDF, up to 5 MB, never travels through the workflow; only what
 * was read of it does.
 */
export async function readCv(key: string): Promise<CvDocument | null> {
	const bytes = await getObject(key);
	if (bytes === null)
		throw ApplicationFailure.nonRetryable(`The bucket holds no CV at ${key}`, "CvNotFound");
	return readPdf(bytes);
}

/**
 * Asks Clef everything there is to ask about the CV (cv/questions.ts), with the job next to it,
 * reading the text state.ts builds, which is kept in the bucket with the questions in `files`. Every
 * question is asked, and the report keeps every answer.
 */
export async function judgeCv({
	brief,
	document,
	now,
	files,
}: {
	brief: JobBrief;
	document: CvDocument;
	/** Today, in ms since the epoch, from the workflow's clock. */
	now: number;
	/** Where the request's files are kept (storage in @xhire/common). */
	files: ClefFiles;
}): Promise<Judgement> {
	return judge({
		files,
		state: renderCvState({ brief, document, now }),
		questions: cvQuestions.render(),
	});
}
