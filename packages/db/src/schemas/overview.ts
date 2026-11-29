/**
 * What the recruiter's overview of an application says, from what each stage left in D1: each
 * stage's date and key facts, and every flag with where it was found. Nothing here is written by a
 * model, and nothing is shown that was not stored. The page reads it (web's server/overview.ts), and
 * so do the tools our agent and MCP server read an application with (schemas/review.ts), so they
 * never disagree.
 */
import { bestOption, msOf, type QuestionStatus, type Stage } from "@xhire/common";

import type { Analysis, GithubActivity, LINKEDIN_FLAGS } from "@/schemas/analyses";
import type {
	AssessmentEvaluation,
	AssessmentReport,
	AssessmentSubmission,
} from "@/schemas/assessments";
import type { Interview } from "@/schemas/interviews";
import type { SCORE_FLAGS, StageScore } from "@/schemas/scores";

/** An interview, with what its stage says of it. */
export type InterviewRecord = {
	interview: Pick<Interview, "invitedAt" | "startedAt" | "endedAt">;
	sections: readonly { questions: readonly { status: QuestionStatus }[] }[];
	/** Its notes, which the overview only counts. */
	notes: readonly unknown[];
	talkedMs: number;
};

/** What each stage left of an application; null for what it has not reached. */
export type StageRecords = {
	analyses: readonly Analysis[];
	score: Pick<StageScore, "flags"> | null;
	screening: InterviewRecord | null;
	technical: InterviewRecord | null;
	submission: Pick<AssessmentSubmission, "assignedAt" | "submittedAt"> | null;
	report: (Pick<AssessmentReport, "rubric" | "answers"> & { secrets: readonly string[] }) | null;
	title: string | null;
};

/** A key fact of a stage, which the overview words. */
export type Fact =
	| { kind: "seniority"; level: string }
	| { kind: "flags"; count: number }
	| { kind: "activity"; level: GithubActivity["level"] }
	| { kind: "length"; seconds: number }
	| { kind: "questions"; done: number; total: number }
	| { kind: "notes"; count: number }
	| { kind: "title"; title: string }
	| { kind: "checks"; met: number; total: number };

/** A stage on the overview: when it last moved, null before it did, and its key facts. */
export type Step = { at: number | null; facts: readonly Fact[] };

/** Where a flag was found: the tab and view of the application that shows it. */
export type Found =
	| { tab: "analysis"; view: "linkedin" | "github" }
	| { tab: "assessment"; view: "code" };

/** What a flag says: LinkedIn's, the score's, or a secret committed to the submission. */
export type FlagKind =
	| (typeof LINKEDIN_FLAGS)[number]
	| (typeof SCORE_FLAGS)[number]
	| "committed-secret";

/** A flag, the details behind it, and where it was found. */
export type Flag = { kind: FlagKind; details: Record<string, string | number>; found: Found };

/** What the overview shows. */
export type Overview = { steps: Record<Stage, Step>; flags: readonly Flag[] };

/** Where each of the score's flags was found. */
const SCORE_FOUND: Record<(typeof SCORE_FLAGS)[number], Found> = {
	"empty-github": { tab: "analysis", view: "github" },
	"empty-linkedin": { tab: "analysis", view: "linkedin" },
};

/** A stage it has not reached. */
const NOT_REACHED: Step = { at: null, facts: [] };

/**
 * LinkedIn's flags, as the analysis found them:
 *   a gap of 9 months → [{ kind: "gap", details: { from, to, months: 9 }, found: LinkedIn }]
 */
function linkedinFlags(analyses: StageRecords["analyses"]): Flag[] {
	return analyses.flatMap((analysis) => {
		if (analysis.source !== "linkedin") return [];
		return analysis.report.flags.map(
			(flag): Flag => ({
				kind: flag.flag,
				details: flag.details,
				found: { tab: "analysis", view: "linkedin" },
			}),
		);
	});
}

/**
 * The score's flags, but for an empty LinkedIn its report already says is empty: a profile read
 * and found empty raises both, and one flag tells it.
 *   ["empty-github"], LinkedIn's flags []                      → empty-github
 *   ["empty-linkedin"], LinkedIn's flags [empty-profile]       → none
 *   ["empty-linkedin"], LinkedIn's flags [], no LinkedIn given → empty-linkedin
 */
function scoreFlags(score: StageRecords["score"], linkedin: readonly Flag[]): Flag[] {
	if (score === null) return [];
	const said = linkedin.some((flag) => flag.kind === "empty-profile");
	return score.flags
		.filter((flag) => flag !== "empty-linkedin" || !said)
		.map((flag) => ({ kind: flag, details: {}, found: SCORE_FOUND[flag] }));
}

/** The flags candidate analysis raised: LinkedIn's, then the score's. */
export function analysisFlags(records: Pick<StageRecords, "analyses" | "score">): Flag[] {
	const linkedin = linkedinFlags(records.analyses);
	return [...linkedin, ...scoreFlags(records.score, linkedin)];
}

/** A flag per secret committed to the submission: its path alone, as what it holds is never read. */
function secretFlags(report: StageRecords["report"]): Flag[] {
	if (report === null) return [];
	return report.secrets.map((path) => ({
		kind: "committed-secret",
		details: { path },
		found: { tab: "assessment", view: "code" },
	}));
}

/**
 * Candidate analysis: when it last read a source, the seniority their CV shows, its flags, and how
 * regularly they contribute.
 */
function analysisStep(analyses: StageRecords["analyses"], flags: readonly Flag[]): Step {
	if (analyses.length === 0) return NOT_REACHED;

	/** The likeliest seniority; none for a CV not read. */
	const seniority = analyses.flatMap((analysis): Fact[] => {
		if (analysis.source !== "cv") return [];
		const best = bestOption(analysis.report.answers.seniority);
		return best === null ? [] : [{ kind: "seniority", level: best.option }];
	});

	/** The flags analysis raised: every one found on its tab. */
	const count = flags.filter((flag) => flag.found.tab === "analysis").length;
	const raised: Fact[] = count > 0 ? [{ kind: "flags", count }] : [];

	/** Their activity over the year; none for a GitHub not read. */
	const activity = analyses.flatMap((analysis): Fact[] => {
		if (analysis.source !== "github" || analysis.report.activity === null) return [];
		return [{ kind: "activity", level: analysis.report.activity.year.level }];
	});
	return {
		at: Math.max(...analyses.map((one) => one.createdAt)),
		facts: [...seniority, ...raised, ...activity],
	};
}

/** An interview's questions done, of all planned: 11 of 12 → { done: 11, total: 12 }. */
export function countQuestions(sections: InterviewRecord["sections"]): {
	done: number;
	total: number;
} {
	const questions = sections.flatMap((section) => section.questions);
	return {
		done: questions.filter((question) => question.status === "done").length,
		total: questions.length,
	};
}

/**
 * An interview: when it ended, or else when they were invited, and once it began its length, the
 * questions done of all planned, and any notes:
 *   talked 14:32, 11 of 12 done, 4 notes → length 872, questions 11 of 12, notes 4
 */
function interviewStep(record: InterviewRecord | null): Step {
	if (record === null) return NOT_REACHED;
	const at = record.interview.endedAt ?? record.interview.invitedAt;
	if (record.interview.startedAt === null) return { at, facts: [] };
	const count = record.notes.length;
	const notes: Fact[] = count > 0 ? [{ kind: "notes", count }] : [];
	return {
		at,
		facts: [
			{ kind: "length", seconds: record.talkedMs / msOf("1s") },
			{ kind: "questions", ...countQuestions(record.sections) },
			...notes,
		],
	};
}

/** A rubric check as Clef was asked it, and what it answered. */
export type Check = { text: string; answer: Readonly<Record<string, number>> | undefined };

/** The report's checks, in order, each with its answer: rubric-1 answers the first. */
export function readChecks(report: Pick<AssessmentReport, "rubric" | "answers">): Check[] {
	return report.rubric.map((text, index) => ({
		text,
		answer: report.answers[`rubric-${index + 1}`],
	}));
}

/** How many of the checks Clef's likeliest answer says were met. */
export function countMet(checks: readonly Check[]): number {
	return checks.filter((check) => bestOption(check.answer)?.option === "met").length;
}

/**
 * How many of the checks were met, once there are checks:
 *   8 asked, 6 likeliest "met" → 6 of 8
 */
function checksOf(report: StageRecords["report"]): Fact[] {
	if (report === null || report.rubric.length === 0) return [];
	return [{ kind: "checks", met: countMet(readChecks(report)), total: report.rubric.length }];
}

/** The assessment: when it was submitted, or else assigned, its title, and its checks. */
function assessmentStep({ submission, report, title }: StageRecords): Step {
	if (submission === null) return NOT_REACHED;
	const named: Fact[] = title === null ? [] : [{ kind: "title", title }];
	return {
		at: submission.submittedAt ?? submission.assignedAt,
		facts: [...named, ...checksOf(report)],
	};
}

/**
 * What evaluating the submission found, as the overview reads it, its secrets from its tree; null
 * before it, or for one skipped, which has no tree:
 *   rubric ["Rate-limits per key"], tree.secrets [".env"] → { rubric, answers, secrets: [".env"] }
 *   skipped as unreadable (summary null)                 → null
 */
export function reportOf(evaluation: AssessmentEvaluation | null): StageRecords["report"] {
	if (evaluation === null || evaluation.report.summary === null) return null;
	return { ...evaluation.report, secrets: evaluation.report.summary.tree.secrets };
}

/** The overview of an application, from what each stage left of it. */
export function readOverview(records: StageRecords): Overview {
	const flags = [...analysisFlags(records), ...secretFlags(records.report)];
	return {
		steps: {
			analysis: analysisStep(records.analyses, flags),
			screening: interviewStep(records.screening),
			assessment: assessmentStep(records),
			technical: interviewStep(records.technical),
		},
		flags,
	};
}
