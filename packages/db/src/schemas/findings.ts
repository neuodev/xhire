/**
 * What the recruiter's Analysis tab reads of each source, from what the stage left in D1, and each
 * stage's summary in the recruiter's language: for the page (web's server/analysis.ts), and for the
 * tools our agent and MCP server read an application with (schemas/review.ts). The questions Clef
 * answered of each source are CV_QUESTIONS, LINKEDIN_QUESTIONS and REPOSITORY_QUESTIONS
 * (schemas/analyses.ts), which the engine asks them by.
 */
import type { Locale } from "@xhire/common";

import type { Analysis } from "@/schemas/analyses";
import { analysisFlags, type Flag } from "@/schemas/overview";
import type { StageScore } from "@/schemas/scores";
import type { Summary } from "@/schemas/summaries";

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

/**
 * Each stage's summary, as its tab shows it: candidate analysis's one per source; null until it is
 * written.
 */
export type StageSummaries = {
	analysis: Record<Analysis["source"], string | null>;
	screening: string | null;
	assessment: string | null;
	technical: string | null;
};

/**
 * Each stage's summary in the recruiter's language (summaryOf), as the overview shows them:
 *   [{ subject: "cv", textByLocale: { en: "Built two APIs." } }], en
 *   → { analysis: { cv: "Built two APIs.", linkedin: null, github: null }, screening: null, … }
 */
export function summariesOf(summaries: readonly WrittenSummary[], locale: Locale): StageSummaries {
	return {
		analysis: {
			cv: summaryOf(summaries, "cv", locale),
			linkedin: summaryOf(summaries, "linkedin", locale),
			github: summaryOf(summaries, "github", locale),
		},
		screening: summaryOf(summaries, "screening", locale),
		assessment: summaryOf(summaries, "assessment", locale),
		technical: summaryOf(summaries, "technical", locale),
	};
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
