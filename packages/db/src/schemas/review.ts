/**
 * What our agent and our MCP server tell a model of one application, stage by stage, as the
 * recruiter's application page shows it: the outputs of get-applicant-overview,
 * get-applicant-analysis, get-applicant-interview and get-applicant-assessment, in the engine
 * (engine/src/agent/tools/applicants.ts) and in web (web/src/mcp/tools/applicants.ts) alike. Each
 * is drawn from the records the page reads, so the page and both tools never disagree, and holds
 * only what the page shows: never a prompt's key, a video, or what a committed secret holds.
 *
 * Times are ISO strings, null for a moment that has not come. Clef's answers are its likeliest
 * option for each question asked, with its probability, under the question's id:
 *   { "experience-relevance": { "same-role": 0.6, adjacent: 0.4 } }
 *   → { "experience-relevance": { option: "same-role", probability: 0.6 } }
 */
import { bestOption, msOf, type Option, STAGES } from "@xhire/common";
import { flatMap, fromEntries, pipe, values } from "remeda";

import {
	CV_QUESTIONS,
	type GithubReport,
	LINKEDIN_QUESTIONS,
	REPOSITORY_QUESTIONS,
} from "@/schemas/analyses";
import {
	type AssessmentReport,
	type AssessmentSubmission,
	SUBMISSION_QUESTIONS,
} from "@/schemas/assessments";
import type { Findings, StageSummaries } from "@/schemas/findings";
import {
	type HeldInterview,
	type Interview,
	type InterviewNote,
	type InterviewQuestion,
	type InterviewReport,
	type InterviewSection,
	type InterviewSolution,
	SCREENING_QUESTIONS,
} from "@/schemas/interviews";
import { countMet, type Flag, type Overview, readChecks } from "@/schemas/overview";
import type { ApplicantProgress, StageStates } from "@/schemas/progress";
import type { AskedQuestion } from "@/schemas/questions";

/** What Clef answered to one question: each option's probability, `{ met: 0.8, "not-met": 0.2 }`. */
type Answer = Readonly<Record<string, number>>;

/** A ms since the epoch as an ISO string; null for a moment that has not come. */
function isoOf(ms: number | null): string | null {
	if (ms === null) return null;
	return new Date(ms).toISOString();
}

/**
 * Clef's likeliest option of an answer kept beside what it is about; null for one it gave none:
 *   { relevant: 0.66, specific: 0.32 } → { option: "relevant", probability: 0.66 };  null → null
 */
function likeliest(answer: Answer | null): Option | null {
	if (answer === null) return null;
	return bestOption(answer);
}

/**
 * Clef's likeliest option for each of these questions it answered, by question id, in the order
 * the ids are declared; a question it was not asked is left out:
 *   { gap: "gap", growth: "growth" }, { gap: { none: 0.9, short: 0.1 } }
 *   → { gap: { option: "none", probability: 0.9 } }
 */
function likeliestOf(
	ids: Readonly<Record<string, string>>,
	answers: Readonly<Record<string, Answer>>,
): Record<string, Option> {
	return pipe(
		values(ids),
		flatMap((id): [string, Option][] => {
			const best = bestOption(answers[id]);
			if (best === null) return [];
			return [[id, best]];
		}),
		fromEntries(),
	);
}

/** A flag as a model reads it: what it says, the details behind it, and where it was found. */
function flagOf(flag: Flag) {
	return { kind: flag.kind, details: flag.details, found: flag.found };
}

/**
 * get-applicant-overview's output: how far the applicant got (their stage, their state in it, since
 * when), then each stage in order with their state in it (null for one not reached), when it last
 * moved, its key facts and its summary, then every flag with where it was found:
 *   { stage: "screening", state: "completed", since: "2026-11-29T09:00:00.000Z",
 *     stages: [{ stage: "analysis", state: "analyzed", at: "…", facts: [{ kind: "seniority",
 *       level: "senior" }], summary: { cv: "Built two APIs.", linkedin: null, github: null } }, …],
 *     flags: [{ kind: "gap", details: { months: 9 }, found: { tab: "analysis", view: "linkedin" } }] }
 */
export function describeOverview({
	progress,
	states,
	overview,
	summaries,
}: {
	progress: ApplicantProgress;
	states: StageStates;
	overview: Overview;
	summaries: StageSummaries;
}) {
	return {
		stage: progress.stage,
		state: progress.state,
		since: new Date(progress.since).toISOString(),
		stages: STAGES.map((stage) => ({
			stage,
			state: states[stage],
			at: isoOf(overview.steps[stage].at),
			facts: overview.steps[stage].facts,
			summary: summaries[stage],
		})),
		flags: overview.flags.map(flagOf),
	};
}

/** The CV's findings: why it was not read, if so, its summary, and Clef's likeliest answers. */
function cvOf(source: Findings["cv"]) {
	if (source.found === null) return null;
	return {
		skipped: source.found.report.skipped,
		summary: source.summary,
		answerByQuestion: likeliestOf(CV_QUESTIONS, source.found.report.answers),
	};
}

/**
 * LinkedIn's findings: as the CV's, its flags, and each recommendation with who its writer was to
 * the candidate and how specific it is, in Clef's likeliest answers (null for one not answered).
 */
function linkedinOf(source: Findings["linkedin"]) {
	if (source.found === null) return null;
	const report = source.found.report;
	return {
		skipped: report.skipped,
		summary: source.summary,
		flags: source.flags.map(flagOf),
		answerByQuestion: likeliestOf(LINKEDIN_QUESTIONS, report.answers),
		recommendations: report.recommendations.map((recommendation) => ({
			writer: recommendation.writer,
			headline: recommendation.headline,
			text: recommendation.text,
			relationship: likeliest(recommendation.relationship),
			quality: likeliest(recommendation.quality),
		})),
	};
}

/** A repository read closely: what it is, their commits there, its tree's counts and how it is built. */
function repositoryOf(repository: GithubReport["repositories"][number]) {
	return {
		name: repository.name,
		url: repository.url,
		commits: repository.commits,
		conventional: repository.conventional,
		tree: repository.summary,
		answerByQuestion: likeliestOf(REPOSITORY_QUESTIONS, repository.answers),
	};
}

/**
 * GitHub's findings: as the CV's, its flags, how regularly they contribute, their work on others'
 * repositories (its counts, without the pull requests' list), and each repository read closely.
 */
function githubOf(source: Findings["github"]) {
	if (source.found === null) return null;
	const report = source.found.report;
	return {
		skipped: report.skipped,
		summary: source.summary,
		flags: source.flags.map(flagOf),
		activity: report.activity,
		openSource: openSourceOf(report.openSource),
		repositories: report.repositories.map(repositoryOf),
	};
}

/**
 * Their work on others' public repositories, as counts; null when GitHub was not read:
 *   2 pull requests, 1 merged, 3 issues → { level: "occasional", pullRequests: 2, merged: 1, issues: 3 }
 */
function openSourceOf(openSource: GithubReport["openSource"]) {
	if (openSource === null) return null;
	return {
		level: openSource.level,
		pullRequests: openSource.pullRequestCount,
		merged: openSource.mergedCount,
		issues: openSource.issueCount,
	};
}

/**
 * get-applicant-analysis's output: their state in candidate analysis, then what it found of each
 * source, null for one not analysed yet:
 *   { state: "analyzed",
 *     cv: { skipped: null, summary: "Built two APIs.", answerByQuestion: { seniority: { option:
 *       "senior", probability: 0.8 } } },
 *     linkedin: { skipped: "no-linkedin", summary: null, flags: [], answerByQuestion: {},
 *       recommendations: [] },
 *     github: null }
 */
export function describeAnalysis({
	states,
	findings,
}: {
	states: StageStates;
	findings: Findings;
}) {
	return {
		state: states.analysis,
		cv: cvOf(findings.cv),
		linkedin: linkedinOf(findings.linkedin),
		github: githubOf(findings.github),
	};
}

/** What an interview left of an application, as the page reads it, and its summary. */
export type InterviewDescribed = Omit<HeldInterview, "sessions"> & {
	/** What it found in a paragraph; null until that is written. */
	summary: string | null;
};

/**
 * A question as the interview left it: what was asked, where it stands, when it began, the
 * interviewer's recap, each listen-for point and whether the answer showed it, and the lines of
 * their repository it showed (null for none).
 */
function questionOf(question: InterviewQuestion) {
	return {
		question: question.question,
		status: question.status,
		startedAt: isoOf(question.startedAt),
		recap: question.recap,
		heard: question.heard,
		code: question.code,
	};
}

/**
 * A note the interviewer took: what it says, when, and the question it is about, null for the
 * interview as a whole.
 */
function noteOf(note: InterviewNote, sections: readonly InterviewSection[]) {
	return {
		text: note.text,
		at: isoOf(note.createdAt),
		question: questionAbout(note, sections),
	};
}

/**
 * The question a note is about, as it was asked; null for a note about the interview as a whole:
 *   note on q1, q1 "Walk me through the rewrite." → "Walk me through the rewrite."
 */
function questionAbout(note: InterviewNote, sections: readonly InterviewSection[]): string | null {
	const about = sections
		.flatMap((section) => section.questions)
		.find((question) => question.id === note.questionId);
	if (about === undefined) return null;
	return about.question;
}

/**
 * What Clef found of a screening interview as a whole, in its likeliest answers; nothing for a
 * technical one, whose findings the page does not show, or before it is evaluated.
 */
function findingsOf(kind: Interview["kind"], report: InterviewReport | null) {
	if (kind !== "screening" || report === null) return null;
	return likeliestOf(SCREENING_QUESTIONS, report.answers);
}

/**
 * The coding question a technical interview asked and the solutions the interviewer saved, as
 * they judged each; null for a screening interview.
 */
function codingOf(
	kind: Interview["kind"],
	question: AskedQuestion | null,
	solutions: readonly InterviewSolution[],
) {
	if (kind !== "technical") return null;
	return {
		question,
		solutions: solutions.map((solution) => ({
			approach: solution.approach,
			language: solution.language,
			code: solution.code,
			time: solution.time,
			space: solution.space,
			status: solution.status,
			notes: solution.notes,
		})),
	};
}

/**
 * get-applicant-interview's output: their state in the stage, then the interview, null before the
 * invitation: when they were invited, until when, when it began and ended and why, the time talked
 * from its first question on, its summary, each section's questions, the interviewer's notes, what
 * Clef found of a screening interview, and a technical one's coding question and solutions:
 *   { state: "completed",
 *     interview: { invitedAt, expiresAt, startedAt, endedAt, endReason: "covered",
 *       talked: { seconds: 872 }, summary: "Explains the rewrite in numbers.",
 *       sections: [{ name: "resume-walkthrough", questions: [{ question: "Walk me through …",
 *         status: "done", … }] }],
 *       notes: [{ text: "Vague on on-call.", at: "…", question: "Walk me through …" }],
 *       findings: { experience: { option: "concrete", probability: 0.7 } }, coding: null } }
 */
export function describeInterview({
	state,
	held,
	question,
}: {
	/** Their state in the interview's stage; null before they reached it. */
	state: StageStates[Interview["kind"]];
	/** What the interview left; null before the invitation. */
	held: InterviewDescribed | null;
	/** The coding question the job asks; null for none, or for a screening interview. */
	question: AskedQuestion | null;
}) {
	if (held === null) return { state, interview: null };
	const interview = held.interview;
	return {
		state,
		interview: {
			invitedAt: isoOf(interview.invitedAt),
			expiresAt: isoOf(interview.expiresAt),
			startedAt: isoOf(interview.startedAt),
			endedAt: isoOf(interview.endedAt),
			endReason: interview.endReason,
			talked: { seconds: held.talkedMs / msOf("1s") },
			summary: held.summary,
			sections: held.sections.map((section) => ({
				name: section.name,
				questions: section.questions.map(questionOf),
			})),
			notes: held.notes.map((note) => noteOf(note, held.sections)),
			findings: findingsOf(interview.kind, held.report),
			coding: codingOf(interview.kind, question, held.solutions),
		},
	};
}

/** What the assessment left of an application, as the page reads it, and its summary. */
export type AssessmentDescribed = {
	submission: AssessmentSubmission;
	report: AssessmentReport | null;
	title: string;
	summary: string | null;
};

/**
 * What evaluating the submission found: why it was not read, if so, each of the recruiter's checks
 * in Clef's likeliest answer (null for one not answered) and how many were met, how it is built,
 * the paths of what look like committed secrets (never what they hold), and what our code counted
 * of it; null before it is evaluated.
 *   2 checks, the first likeliest met → { checks: [{ text, answer: { option: "met", … } }, …], met: 1 }
 */
function evaluationOf(report: AssessmentReport | null) {
	if (report === null) return null;
	const checks = readChecks(report);
	return {
		skipped: report.skipped,
		checks: checks.map((check) => ({ text: check.text, answer: bestOption(check.answer) })),
		met: countMet(checks),
		answerByQuestion: likeliestOf(SUBMISSION_QUESTIONS, report.answers),
		secrets: report.summary === null ? [] : report.summary.tree.secrets,
		measures: report.summary,
	};
}

/**
 * get-applicant-assessment's output: their state in the stage, then the assessment, null before it
 * is assigned or for a job with none: its title, when it was assigned, opened and submitted, the
 * repository submitted, its summary, and what evaluating it found:
 *   { state: "evaluated",
 *     assessment: { title: "Rate limiter", assignedAt, openedAt, submittedAt,
 *       repository: "https://github.com/galal/rate-limiter", summary: "Covers every check.",
 *       evaluation: { skipped: null, checks: […], met: 6, answerByQuestion: {…}, secrets: [],
 *         measures: {…} } } }
 */
export function describeAssessment({
	state,
	assessment,
}: {
	/** Their state in the assessment's stage; null before they reached it. */
	state: StageStates["assessment"];
	/** What the assessment left; null before it is assigned, or for a job with none. */
	assessment: AssessmentDescribed | null;
}) {
	if (assessment === null) return { state, assessment: null };
	const submission = assessment.submission;
	return {
		state,
		assessment: {
			title: assessment.title,
			assignedAt: isoOf(submission.assignedAt),
			openedAt: isoOf(submission.openedAt),
			submittedAt: isoOf(submission.submittedAt),
			repository: submission.repositoryUrl,
			summary: assessment.summary,
			evaluation: evaluationOf(assessment.report),
		},
	};
}
