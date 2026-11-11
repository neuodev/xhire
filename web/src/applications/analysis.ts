import type { Locale } from "@xhire/common";
import type { Analysis, StageScore, Summary } from "@xhire/db/schemas";

import { analysisFlags, type Flag } from "@/applications/overview";

/** What the recruiter's Analysis tab reads of each source, from what the stage left in D1. */

/** The CV's questions, in the order the grid shows them. */
export const CV_QUESTIONS = [
	"experience",
	"experience-relevance",
	"accomplishments",
	"growth",
	"gap",
	"seniority",
];

/** LinkedIn's questions about the profile, in the order the grid shows them. */
export const LINKEDIN_QUESTIONS = ["timeline-match", "titles-match", "activity", "photo"];

/** The questions about a repository read closely, in the order the grid shows them. */
export const REPOSITORY_QUESTIONS = [
	"complexity",
	"structure",
	"testing",
	"docs",
	"error-handling",
	"security",
	"commits",
];

/** A summary as the page reads it: what it summarises, and its text in each language written. */
export type WrittenSummary = Pick<Summary, "subject" | "textByLocale">;

/** What the stage left of an application, and the language the recruiter reads it in. */
export type AnalysisRecords = {
	analyses: readonly Analysis[];
	score: Pick<StageScore, "flags"> | null;
	summaries: readonly WrittenSummary[];
	locale: Locale;
};

/**
 * The subject's summary in the recruiter's language, or else in the one language it was written
 * in; null until it is written:
 *   [{ subject: "cv", textByLocale: { ar: "(Arabic)", en: "Built two APIs." } }], cv, en → "Built two APIs."
 *   [{ subject: "cv", textByLocale: { en: "Built two APIs." } }], cv, ar → "Built two APIs."
 */
export function summaryOf(
	summaries: readonly WrittenSummary[],
	subject: Summary["subject"],
	locale: Locale,
): string | null {
	/** Its text in the recruiter's language first, then in each it was written in. */
	const texts = summaries
		.filter((written) => written.subject === subject)
		.flatMap((written) => [written.textByLocale[locale], ...Object.values(written.textByLocale)]);
	return texts.find((text) => text !== undefined) ?? null;
}

/** A source: its analysis, null before it was read, and its summary, null until it is written. */
type Source<Kind extends Analysis["source"]> = {
	found: Extract<Analysis, { source: Kind }> | null;
	summary: string | null;
};

/** What each source's view shows. */
export type Findings = {
	cv: Source<"cv">;
	linkedin: Source<"linkedin"> & { flags: readonly Flag[] };
	github: Source<"github"> & { flags: readonly Flag[] };
};

/** Each source's analysis and summary, and the flags found on it. */
export function readFindings(records: AnalysisRecords): Findings {
	const flags = analysisFlags(records);

	return {
		cv: {
			found: records.analyses.find((analysis) => analysis.source === "cv") ?? null,
			summary: summaryOf(records.summaries, "cv", records.locale),
		},
		linkedin: {
			found: records.analyses.find((analysis) => analysis.source === "linkedin") ?? null,
			summary: summaryOf(records.summaries, "linkedin", records.locale),
			flags: flags.filter((flag) => flag.found.view === "linkedin"),
		},
		github: {
			found: records.analyses.find((analysis) => analysis.source === "github") ?? null,
			summary: summaryOf(records.summaries, "github", records.locale),
			flags: flags.filter((flag) => flag.found.view === "github"),
		},
	};
}
