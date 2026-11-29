/**
 * What our agent's and MCP server's get-applicant-… tools tell a model of an application
 * (src/schemas/review.ts): each stage as its tab shows it, from the records the page reads.
 */
import { submissionSummary } from "@test/assessments";
import {
	newApplicationId,
	newInterviewId,
	newInterviewQuestionId,
	newNoteId,
	newSectionId,
} from "@xhire/common";
import { describe, expect, it } from "vitest";

import type { Analysis, GithubReport } from "@/schemas/analyses";
import type { AssessmentReport } from "@/schemas/assessments";
import { readFindings } from "@/schemas/findings";
import type { Interview, InterviewQuestion, InterviewReport } from "@/schemas/interviews";
import { readOverview } from "@/schemas/overview";
import type { StageStates } from "@/schemas/progress";
import type { AskedQuestion } from "@/schemas/questions";
import {
	describeAnalysis,
	describeAssessment,
	describeInterview,
	describeOverview,
	type InterviewDescribed,
} from "@/schemas/review";

/** Whose application this is. */
const APPLICATION = newApplicationId();

/** Nov 29, 2026, 09:00 UTC, in ms since the epoch, and as an ISO string. */
const NOV_29 = Date.UTC(2026, 10, 29, 9);
const NOV_29_ISO = "2026-11-29T09:00:00.000Z";

/** The applicant's state in each stage: analysed, then their screening interview completed. */
const STATES: StageStates = {
	analysis: "analyzed",
	screening: "completed",
	assessment: null,
	technical: null,
};

describe("describeOverview", () => {
	it("tells how far they got, each stage with its state, date, facts and summary, and the flags", () => {
		const overview = readOverview({
			analyses: [],
			score: { flags: ["empty-github"] },
			screening: null,
			technical: null,
			submission: { assignedAt: NOV_29, submittedAt: null },
			report: null,
			title: "Rate limiter",
		});

		const described = describeOverview({
			progress: { stage: "screening", state: "completed", since: NOV_29 },
			states: STATES,
			overview,
			summaries: {
				analysis: { cv: "Built two APIs.", linkedin: null, github: null },
				screening: "Answered every question.",
				assessment: null,
				technical: null,
			},
		});

		expect(described).toEqual({
			stage: "screening",
			state: "completed",
			since: NOV_29_ISO,
			stages: [
				{
					stage: "analysis",
					state: "analyzed",
					at: null,
					facts: [],
					summary: { cv: "Built two APIs.", linkedin: null, github: null },
				},
				{
					stage: "screening",
					state: "completed",
					at: null,
					facts: [],
					summary: "Answered every question.",
				},
				{
					stage: "assessment",
					state: null,
					at: NOV_29_ISO,
					facts: [{ kind: "title", title: "Rate limiter" }],
					summary: null,
				},
				{ stage: "technical", state: null, at: null, facts: [], summary: null },
			],
			flags: [{ kind: "empty-github", details: {}, found: { tab: "analysis", view: "github" } }],
		});
	});
});

/** The CV read, Clef sure of their seniority and leaving `gap` unanswered. */
const CV: Analysis = {
	applicationId: APPLICATION,
	version: 1,
	createdAt: NOV_29,
	source: "cv",
	report: {
		skipped: null,
		answers: { seniority: { senior: 0.8, mid: 0.2 }, gap: {}, "question-9": { yes: 1 } },
		prompt: "applications/a/analysis/prompts/cv.txt",
	},
};

/** LinkedIn read, finding a gap, with one recommendation Clef answered and one it did not. */
const LINKEDIN: Analysis = {
	applicationId: APPLICATION,
	version: 1,
	createdAt: NOV_29,
	source: "linkedin",
	report: {
		skipped: null,
		flags: [{ flag: "gap", details: { months: 9 } }],
		recommendations: [
			{
				writer: "Omar Hassan",
				headline: "Engineering Manager at Paymob",
				text: "Galal led the refunds rewrite.",
				relationship: { "managed-directly": 0.7, peer: 0.3 },
				quality: { specific: 0.6, generic: 0.4 },
			},
			{
				writer: null,
				headline: null,
				text: "Great to work with.",
				relationship: null,
				quality: null,
			},
		],
		answers: { "timeline-match": { consistent: 0.9, "minor-differences": 0.1 } },
		prompt: null,
	},
};

/** Weekly contributions over the year and its last half. */
const WEEKLY = {
	year: { level: "weekly", activeDays: 120, contributions: 400 },
	halfYear: { level: "weekly", activeDays: 60, contributions: 200 },
} satisfies GithubReport["activity"];

/** GitHub read: weekly activity, a little open source, and one repository read closely. */
const GITHUB: Analysis = {
	applicationId: APPLICATION,
	version: 1,
	createdAt: NOV_29,
	source: "github",
	report: {
		skipped: null,
		activity: WEEKLY,
		pick: null,
		repositories: [
			{
				name: "rate-limiter",
				url: "https://github.com/galal/rate-limiter",
				summary: submissionSummary().tree,
				conventional: { level: "most", commits: 10, conventional: 8 },
				commits: 10,
				answers: { complexity: { service: 0.7, toy: 0.3 } },
				prompt: null,
			},
		],
		openSource: {
			level: "occasional",
			pullRequestCount: 2,
			mergedCount: 1,
			issueCount: 3,
			pullRequests: [],
			issues: [],
			answers: {},
			prompt: null,
		},
	},
};

/** GitHub given but not read: nothing measured. */
const GITHUB_UNREAD: Analysis = {
	...GITHUB,
	report: {
		skipped: "unreadable",
		activity: null,
		pick: null,
		repositories: [],
		openSource: null,
	},
};

describe("describeAnalysis", () => {
	it("tells each source's summary and Clef's likeliest answers, LinkedIn's recommendations and GitHub's measures", () => {
		const findings = readFindings({
			analyses: [CV, LINKEDIN, GITHUB],
			score: null,
			summaries: [{ subject: "cv", textByLocale: { en: "Built two APIs." } }],
			locale: "en",
		});

		const described = describeAnalysis({ states: STATES, findings });

		expect(described).toEqual({
			state: "analyzed",
			cv: {
				skipped: null,
				summary: "Built two APIs.",
				answerByQuestion: { seniority: { option: "senior", probability: 0.8 } },
			},
			linkedin: {
				skipped: null,
				summary: null,
				flags: [
					{ kind: "gap", details: { months: 9 }, found: { tab: "analysis", view: "linkedin" } },
				],
				answerByQuestion: { "timeline-match": { option: "consistent", probability: 0.9 } },
				recommendations: [
					{
						writer: "Omar Hassan",
						headline: "Engineering Manager at Paymob",
						text: "Galal led the refunds rewrite.",
						relationship: { option: "managed-directly", probability: 0.7 },
						quality: { option: "specific", probability: 0.6 },
					},
					{
						writer: null,
						headline: null,
						text: "Great to work with.",
						relationship: null,
						quality: null,
					},
				],
			},
			github: {
				skipped: null,
				summary: null,
				flags: [],
				activity: WEEKLY,
				openSource: { level: "occasional", pullRequests: 2, merged: 1, issues: 3 },
				repositories: [
					{
						name: "rate-limiter",
						url: "https://github.com/galal/rate-limiter",
						commits: 10,
						conventional: { level: "most", commits: 10, conventional: 8 },
						tree: submissionSummary().tree,
						answerByQuestion: { complexity: { option: "service", probability: 0.7 } },
					},
				],
			},
		});
	});

	it("has nothing of a source not analysed, and no measures of a GitHub not read", () => {
		const findings = readFindings({
			analyses: [GITHUB_UNREAD],
			score: null,
			summaries: [],
			locale: "en",
		});

		const described = describeAnalysis({ states: STATES, findings });

		const none = readFindings({ analyses: [], score: null, summaries: [], locale: "en" });
		expect(describeAnalysis({ states: STATES, findings: none }).github).toBeNull();
		expect(described.cv).toBeNull();
		expect(described.linkedin).toBeNull();
		expect(described.github).toEqual({
			skipped: "unreadable",
			summary: null,
			flags: [],
			activity: null,
			openSource: null,
			repositories: [],
		});
	});
});

/** A question of the interview, done, with what the interviewer heard. */
const ASKED: InterviewQuestion = {
	id: newInterviewQuestionId(),
	sectionId: newSectionId(),
	position: 0,
	question: "Walk me through the refunds rewrite.",
	priority: "must",
	minutes: 3,
	followUps: [],
	listenFor: ["Their own part in it."],
	code: { path: "src/limiter.ts", from: 42, to: 67 },
	truth: null,
	recap: "Led it himself.",
	heard: [{ point: "Their own part in it.", shown: true }],
	status: "done",
	startedAt: NOV_29,
	endedAt: NOV_29 + 1,
};

/** An interview held from NOV_29, of `kind`, completed. */
function interviewOf(kind: Interview["kind"]): Interview {
	return {
		id: newInterviewId(),
		applicationId: APPLICATION,
		kind,
		status: "completed",
		plan: "applications/a/interviews/plan.json",
		invitedAt: NOV_29,
		expiresAt: NOV_29 + 1,
		openedAt: NOV_29,
		joinedAt: NOV_29,
		rejoinedAt: null,
		startedAt: NOV_29,
		leftAt: null,
		endedAt: NOV_29,
		endReason: "covered",
		video: "applications/a/interviews/video.mp4",
	};
}

/** What Clef found of a screening interview: concrete experience, and an answer to question 1. */
const SCREENING_REPORT: InterviewReport = {
	skipped: null,
	summary: {
		reason: "covered",
		must: { done: 1, total: 1 },
		talkedMs: 872_000,
		transcripts: { read: 1, lost: 0 },
	},
	answers: { experience: { concrete: 0.7, general: 0.3 }, "question-1": { direct: 1 } },
	prompt: null,
};

/** What a `kind` interview left: one section, a note on its question and one on the whole call. */
function heldOf(kind: Interview["kind"], report: InterviewReport | null): InterviewDescribed {
	const interview = interviewOf(kind);
	return {
		interview,
		sections: [
			{
				id: ASKED.sectionId,
				interviewId: interview.id,
				name: "resume-walkthrough",
				position: 0,
				questions: [ASKED],
			},
		],
		notes: [
			{
				id: newNoteId(),
				interviewId: interview.id,
				questionId: ASKED.id,
				text: "Vague on on-call.",
				createdAt: NOV_29,
			},
			{
				id: newNoteId(),
				interviewId: interview.id,
				questionId: null,
				text: "Asked to switch to English.",
				createdAt: NOV_29,
			},
		],
		talkedMs: 872_000,
		solutions: [
			{
				interviewId: interview.id,
				approach: "naive",
				language: "python",
				code: "def two_sum(nums, target):",
				time: "O(n^2)",
				space: "O(1)",
				status: "working",
				notes: null,
				savedAt: NOV_29,
			},
		],
		report,
		summary: "Explains the rewrite in numbers.",
	};
}

/** The coding question a technical interview asks. */
const TWO_SUM: AskedQuestion = {
	title: "Two Sum",
	difficulty: "easy",
	statement: "Find two numbers.",
};

describe("describeInterview", () => {
	it("has no interview before the invitation", () => {
		expect(describeInterview({ state: null, held: null, question: null })).toEqual({
			state: null,
			interview: null,
		});
	});

	it("tells a screening interview's times, questions, notes and what Clef found of it", () => {
		const described = describeInterview({
			state: "completed",
			held: heldOf("screening", SCREENING_REPORT),
			question: TWO_SUM,
		});

		expect(described).toEqual({
			state: "completed",
			interview: {
				invitedAt: NOV_29_ISO,
				expiresAt: "2026-11-29T09:00:00.001Z",
				startedAt: NOV_29_ISO,
				endedAt: NOV_29_ISO,
				endReason: "covered",
				talked: { seconds: 872 },
				summary: "Explains the rewrite in numbers.",
				sections: [
					{
						name: "resume-walkthrough",
						questions: [
							{
								question: "Walk me through the refunds rewrite.",
								status: "done",
								startedAt: NOV_29_ISO,
								recap: "Led it himself.",
								heard: [{ point: "Their own part in it.", shown: true }],
								code: { path: "src/limiter.ts", from: 42, to: 67 },
							},
						],
					},
				],
				notes: [
					{
						text: "Vague on on-call.",
						at: NOV_29_ISO,
						question: "Walk me through the refunds rewrite.",
					},
					{ text: "Asked to switch to English.", at: NOV_29_ISO, question: null },
				],
				findings: { experience: { option: "concrete", probability: 0.7 } },
				coding: null,
			},
		});
	});

	it("finds nothing of a screening interview before it is evaluated", () => {
		const described = describeInterview({
			state: "completed",
			held: heldOf("screening", null),
			question: null,
		});

		expect(described.interview?.findings).toBeNull();
	});

	it("tells a technical interview's coding question and solutions, and no findings", () => {
		const described = describeInterview({
			state: "completed",
			held: heldOf("technical", null),
			question: TWO_SUM,
		});

		expect(described.interview?.findings).toBeNull();
		expect(described.interview?.coding).toEqual({
			question: TWO_SUM,
			solutions: [
				{
					approach: "naive",
					language: "python",
					code: "def two_sum(nums, target):",
					time: "O(n^2)",
					space: "O(1)",
					status: "working",
					notes: null,
				},
			],
		});
	});
});

/** A submission assigned and submitted on NOV_29. */
const SUBMISSION = {
	applicationId: APPLICATION,
	assignedAt: NOV_29,
	openedAt: null,
	submittedAt: NOV_29,
	repositoryUrl: "https://github.com/galal/rate-limiter",
	dormantAt: null,
};

/** What evaluating it found: two checks, the first met; a committed .env. */
const EVALUATED: AssessmentReport = {
	skipped: null,
	rubric: ["Rate-limits per key", "Has tests"],
	summary: submissionSummary([".env"]),
	answers: { "rubric-1": { met: 0.9, "not-met": 0.1 }, testing: { thorough: 0.6, none: 0.4 } },
	prompt: null,
};

describe("describeAssessment", () => {
	it("has no assessment before it is assigned", () => {
		expect(describeAssessment({ state: null, assessment: null })).toEqual({
			state: null,
			assessment: null,
		});
	});

	it("tells the submission and what evaluating it found", () => {
		const described = describeAssessment({
			state: "evaluated",
			assessment: {
				submission: SUBMISSION,
				report: EVALUATED,
				title: "Rate limiter",
				summary: "Covers every check.",
			},
		});

		expect(described).toEqual({
			state: "evaluated",
			assessment: {
				title: "Rate limiter",
				assignedAt: NOV_29_ISO,
				openedAt: null,
				submittedAt: NOV_29_ISO,
				repository: "https://github.com/galal/rate-limiter",
				summary: "Covers every check.",
				evaluation: {
					skipped: null,
					checks: [
						{ text: "Rate-limits per key", answer: { option: "met", probability: 0.9 } },
						{ text: "Has tests", answer: null },
					],
					met: 1,
					answerByQuestion: { testing: { option: "thorough", probability: 0.6 } },
					secrets: [".env"],
					measures: submissionSummary([".env"]),
				},
			},
		});
	});

	it("has no evaluation before it is written, and no secrets of a submission not read", () => {
		const assessment = {
			submission: SUBMISSION,
			report: null,
			title: "Rate limiter",
			summary: null,
		};
		const unread: AssessmentReport = {
			skipped: "unreadable",
			rubric: [],
			summary: null,
			answers: {},
			prompt: null,
		};

		expect(
			describeAssessment({ state: "submitted", assessment }).assessment?.evaluation,
		).toBeNull();
		expect(
			describeAssessment({ state: "evaluated", assessment: { ...assessment, report: unread } })
				.assessment?.evaluation,
		).toEqual({
			skipped: "unreadable",
			checks: [],
			met: 0,
			answerByQuestion: {},
			secrets: [],
			measures: null,
		});
	});
});
