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

/** What the stage left of an application. */
export type AnalysisRecords = {
	analyses: readonly Analysis[];
	score: Pick<StageScore, "flags"> | null;
	summaries: readonly Pick<Summary, "subject" | "text">[];
};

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

	/** A source's summary; null until it is written. */
	const summaryOf = (subject: Summary["subject"]) =>
		records.summaries.find((summary) => summary.subject === subject)?.text ?? null;

	return {
		cv: {
			found: records.analyses.find((analysis) => analysis.source === "cv") ?? null,
			summary: summaryOf("cv"),
		},
		linkedin: {
			found: records.analyses.find((analysis) => analysis.source === "linkedin") ?? null,
			summary: summaryOf("linkedin"),
			flags: flags.filter((flag) => flag.found.view === "linkedin"),
		},
		github: {
			found: records.analyses.find((analysis) => analysis.source === "github") ?? null,
			summary: summaryOf("github"),
			flags: flags.filter((flag) => flag.found.view === "github"),
		},
	};
}
