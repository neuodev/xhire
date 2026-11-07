import type { ApplicationId } from "@xhire/common";
import type { Summary } from "@xhire/db/schemas";

import { cvSummary } from "@/summary/cv";
import { githubSummary } from "@/summary/github";
import { linkedinSummary } from "@/summary/linkedin";
import { screeningSummary } from "@/summary/screening";
import type { Summarizing } from "@/summary/shared";

/** What writing each subject's summary takes, by the subject D1 keeps it under. */
export const SUMMARIES = {
	linkedin: linkedinSummary,
	cv: cvSummary,
	github: githubSummary,
	screening: screeningSummary,
} satisfies Partial<Record<Summary["subject"], Summarizing>>;

/** A subject a summary is written of. */
export type SummarySubject = keyof typeof SUMMARIES;

/** One summary: the application, and what of it to summarise. */
export type SummaryArgs = {
	/** The application to summarise. */
	applicationId: ApplicationId;
	/** What to summarise. */
	subject: SummarySubject;
};
