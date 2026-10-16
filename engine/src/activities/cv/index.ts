import { ApplicationFailure } from "@temporalio/activity";

import { readPdf } from "@/activities/cv/pdf";
import { getObject } from "@/clients/r2";
import type { CvDocument } from "@/cv/document";

/**
 * The CV activities: fetching the CV the candidate applied with from the bucket, and reading
 * its PDF.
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
