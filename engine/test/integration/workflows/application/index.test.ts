import { fileURLToPath } from "node:url";
import { ApplicationFailure, Context } from "@temporalio/activity";
import type { WorkflowHandle } from "@temporalio/client";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import {
	bundleWorkflowCode,
	DefaultLogger,
	type LogEntry,
	Runtime,
	Worker,
} from "@temporalio/worker";
import { submission } from "@test/assessment";
import { document } from "@test/cv";
import { code, githubProfile, pullRequest, repository, treeSummary } from "@test/github";
import { BATCH_ID, buildCallIds } from "@test/ids";
import { plan } from "@test/interview";
import { brief, profile } from "@test/linkedin";
import { buildPlan, buildEvidence as buildTechnicalEvidence, FILES } from "@test/technical";
import {
	type ApplicationId,
	ApplicationIdSchema,
	asTransactionId,
	egp,
	fraction,
	type InterviewEndReason,
	type InterviewId,
	InterviewIdSchema,
	JobIdSchema,
	newApplicationId,
	newInterviewQuestionId,
	newSectionId,
	newTransactionId,
	OrgIdSchema,
	PRICE_BY_STAGE,
	points,
	pricesFor,
	type Stage,
	safe,
	storage,
} from "@xhire/common";
import type {
	Analysis,
	ApplicationFullState,
	AssessmentEvaluation,
	InterviewEvaluation,
	InterviewWithProgress,
	ModelUsage,
	NewInterview,
	StageScore,
	StoredCharge,
	Transaction,
} from "@xhire/db/node";
import {
	ANALYSIS_SOURCES,
	type InterviewQuestion,
	type InterviewSection,
	type ScreeningSkipReason,
} from "@xhire/db/schemas";
import type { ReminderType } from "@xhire/email";
import {
	APPLICATION_WORKFLOW,
	type ApplicationIdlePhase,
	type ApplicationSignal,
	applicationWorkflowId,
	buildDeploymentWorkflowId,
	MEDIA_TASK_QUEUE,
} from "@xhire/workflows";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as real from "@/activities";
import type { Applicant } from "@/activities/application";
import type { AssessmentEmail } from "@/activities/assessment";
import type { TechnicalJudgement } from "@/activities/interview/technical";
import type * as video from "@/activities/video";
import { VERSION as ASSESSMENT_VERSION } from "@/assessment/criteria";
import { bundlerOptions } from "@/bundler";
import type { Answers } from "@/clients/clef";
import { VERSION as GITHUB_VERSION } from "@/github/criteria";
import { LOOK_AGAIN_MS, type Room, UNKNOWN_LIMIT_MS } from "@/interview/decide";
import { EVALUATE_AGAIN_MS, VERSION as EVALUATION_VERSION } from "@/interview/screening/criteria";
import { callPlan, callSections, PLAN_VERSION, type PlanAnswer } from "@/interview/screening/plan";
import type { ScreeningEvidence } from "@/interview/screening/state";
import { VERSION as TECHNICAL_EVALUATION_VERSION } from "@/interview/technical/criteria";
import type { PlanAnswer as TechnicalAnswer } from "@/interview/technical/plan";
import { VERSION as LINKEDIN_VERSION } from "@/linkedin/criteria";
import { VERSION as SCORE_VERSION } from "@/scoring/analysis";
import { VERSION as ASSESSMENT_SCORE_VERSION } from "@/scoring/assessment";
import { VERSION as SCREENING_SCORE_VERSION } from "@/scoring/screening";
import { VERSION as TECHNICAL_SCORE_VERSION } from "@/scoring/technical";
import type { CheckedAnswer } from "@/shared/attempts";
import type { Judgement, ModelRequest } from "@/shared/judge";
import {
	type AssessmentSummarySources,
	renderAssessmentSummaryMessage,
} from "@/summary/assessment";
import { renderScreeningSummaryMessage, type ScreeningSummarySources } from "@/summary/screening";
import type { SummaryAnswer } from "@/summary/shared";
import { renderTechnicalSummaryMessage, type TechnicalSummarySources } from "@/summary/technical";
import { GIVE_UP_EVALUATING_MS } from "@/workflows/application/interview";
import { isSamePhase } from "@/workflows/application/phase";
import { MAX_REMINDERS, REMINDER_INTERVAL_MS } from "@/workflows/application/state";
import { summaryWorkflowId } from "@/workflows/application/summary";
import { SUMMARY_WORKFLOW } from "@/workflows/summary";

/** Where the workflows are, for the bundle every test runs. */
const WORKFLOWS = fileURLToPath(new URL("../../../../src/workflows/index.ts", import.meta.url));

/** The queue the test's worker and its runs share. */
const TASK_QUEUE = "test";

/** Every activity the engine has, by name: what `stub` stands in for. */
type Activities = typeof real & typeof video;

/**
 * An in-process Temporal test server with a skippable clock, and the workflows bundled once
 * for every test in the file.
 */
let env: TestWorkflowEnvironment;
let bundle: string;

/** What the workflows and the worker logged as a warning or worse, for a test to read. */
const logged: LogEntry[] = [];

beforeAll(async () => {
	// Installed before anything else reaches Temporal's runtime, which is set only once.
	Runtime.install({
		logger: new DefaultLogger("WARN", (entry) => {
			logged.push(entry);
		}),
	});
	env = await TestWorkflowEnvironment.createTimeSkipping();
	({ code: bundle } = await bundleWorkflowCode({ workflowsPath: WORKFLOWS, ...bundlerOptions }));
});

afterAll(async () => {
	await env.teardown();
});

/** The organisation hiring, which what analysis spends is charged to. */
const ORG = OrgIdSchema.parse("org_2ZhireAcme");

/** The organisation's job the application is for. */
const JOB = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");

/**
 * The application the stubs read: a senior backend job, and a candidate with a LinkedIn and a
 * GitHub, unless overridden.
 */
function applicant(applicationId: ApplicationId, overrides: Partial<Applicant> = {}): Applicant {
	return {
		applicationId,
		orgId: ORG,
		jobId: JOB,
		brief,
		linkedinUsername: "galal-ahmed",
		githubUsername: "galal",
		experienceYears: 5,
		cvKey: "cvs/user_2Z/cv.pdf",
		...overrides,
	};
}

/** What the stub reads of the CV. */
const cv = document("Galal Ahmed\nSenior Backend Engineer at Paymob, 2022 to present");

/** Clef's answers about the profile: it agrees with the CV. */
const answers = {
	"timeline-match": { consistent: 1 },
	"titles-match": { consistent: 0.9, "minor-differences": 0.1 },
};

/** Clef's answers about the CV: a senior backend engineer, still growing, with no gap. */
const cvAnswers = {
	experience: { work: 1 },
	"experience-relevance": { "same-role": 1 },
	accomplishments: { "measured-outcomes": 0.7, "some-outcomes": 0.3 },
	growth: { steady: 1 },
	gap: { none: 1 },
	seniority: { senior: 0.8, mid: 0.2 },
};

/** Clef's answers about the picked repository: an application, documented, well tested. */
const repositoryAnswers = {
	complexity: { application: 0.8, utility: 0.2 },
	commits: { logical: 1 },
	docs: { usage: 1 },
	structure: { conventional: 1 },
	testing: { partial: 1 },
	"error-handling": { deliberate: 1 },
	security: { basic: 1 },
};

/** Clef's answers about the submission: it meets its first check, and partly its second. */
const assessmentAnswers = {
	"rubric-1": { met: 0.9, "partly-met": 0.1 },
	"rubric-2": { "partly-met": 1 },
	architecture: { layered: 1 },
};

/**
 * Clef's answers about the call: deep, and three quarters behind the CV, the rest not reached:
 *
 *   stands-behind-cv  0.5 × 1 + 0.5 × 0.5 = 0.75
 *   score             100 × (20 × 1 + 20 × 0.75) / (20 + 20) = 87.5
 *   confidence        (20 + 20) / 100 = 0.4
 */
const screeningAnswers = {
	"technical-depth": { deep: 1 },
	"stands-behind-cv": { "stands-behind": 0.5, wavered: 0.5 },
	"question-1": { answered: 1 },
};

/** The score screeningAnswers come to, in hundredths of a point: 87.5; see them. */
const SCREENING_SCORE = 8_750;

/** The confidence screeningAnswers come to, in ten-thousandths of 1: 0.4; see them. */
const SCREENING_CONFIDENCE = 4_000;

/** How long the stubbed call talked, in ms: 9 × 60,000 = 540,000. */
const TALKED_MS = 540_000;

/** A must question of the plan, pending unless said otherwise. */
function buildQuestion(fields: Partial<InterviewQuestion> = {}): InterviewQuestion {
	return {
		id: newInterviewQuestionId(),
		sectionId: newSectionId(),
		position: 0,
		question: "Why Kafka?",
		code: null,
		truth: null,
		priority: "must",
		minutes: 3,
		followUps: [],
		listenFor: [],
		status: "pending",
		startedAt: null,
		endedAt: null,
		recap: null,
		heard: null,
		...fields,
	};
}

/** A section of the plan with these questions. */
function buildSection(questions: InterviewQuestion[]): InterviewSection {
	return {
		id: newSectionId(),
		interviewId: INTERVIEW_ID,
		name: "technical-skills",
		position: 0,
		questions,
	};
}

/**
 * What a call the agent ended leaves, as the stubbed readScreeningEvidence reads it: one of its two must
 * questions done, one transcript read and one lost.
 */
function buildEvidence(fields: Partial<ScreeningEvidence> = {}): ScreeningEvidence {
	const done = buildQuestion({ status: "done", startedAt: 1, endedAt: 2 });
	return {
		brief,
		cv: "Led the payments team at Paymob.",
		analyzed: { cv: null, linkedin: null, github: null },
		sections: [buildSection([done, buildQuestion()])],
		notes: [],
		calls: [["Candidate: It kept up."]],
		lost: 1,
		talkedMs: TALKED_MS,
		...fields,
	};
}

/** The activities that analyze the CV, which run side by side with LinkedIn's. */
const CV_ACTIVITIES = new Set(["readCv", "judgeCv"]);

/** The activities that analyze GitHub, which run side by side with LinkedIn's and the CV's. */
const GITHUB_ACTIVITIES = new Set([
	"readGithubProfile",
	"pickGithubRepositories",
	"judgeGithubPullRequests",
	"readGithubRepository",
	"judgeGithubRepository",
]);

/** Analysis saves one report per source: LinkedIn's, the CV's and GitHub's. */
const SOURCES = 3;

/** The report saved for one source. */
function report(saved: readonly Analysis[], source: Analysis["source"]) {
	return saved.find((analysis) => analysis.source === source)?.report;
}

/**
 * The key the workflow names for a text Clef read, under the application's folder:
 * promptAt("analysis/prompts/github/pick") matches
 * applications/<application id>/analysis/prompts/github/pick/prompt.txt.
 */
function promptAt(path: string) {
	return expect.stringMatching(new RegExp(`^applications/[0-9a-f-]{36}/${path}/prompt\\.txt$`));
}

/** The input tokens each stubbed judge reports Clef read. */
const TOKENS = {
	cv: 4_526,
	linkedin: 5_841,
	pick: 26_050,
	pullRequests: 7_057,
	repository: 12_208,
	assessment: 41_300,
	screening: 5_900,
};

/** What Clef's reading of the call costs, in USD: 5,900 × 0.24 / 1,000,000 = 0.001416. */
const EVALUATION_COST_USD = 0.001416;

/**
 * A judgement as a judge returns it: Clef's answers, the key it was told to keep the text under,
 * and a Clef request of these input tokens.
 */
function judged(answered: Answers, prompt: string, inputTokens: number): Judgement {
	const request: ModelRequest = {
		model: "clef",
		mode: "direct",
		prompt,
		inputTokens,
		outputTokens: 0,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
	};
	return { answers: answered, prompt, request };
}

/** How many segments the stubbed plan cuts a call's video into. */
const SEGMENTS = 2;

/** The activities that build a call's video of SEGMENTS segments, in order. */
const VIDEO_CALLS = [
	"awaitRecordings",
	"planVideo",
	"storeSlate",
	"renderSegment",
	"renderSegment",
	"renderAudio",
	"composeVideo",
	"saveVideo",
];

/** What D1 holds of an application the candidate has only just applied with. */
const NOTHING_DONE: ApplicationFullState = {
	applicationId: newApplicationId(),
	jobId: JOB,
	charges: [],
	screening: null,
	technical: null,
	submission: null,
	assessmentEvaluated: false,
	screeningEvaluated: false,
	technicalEvaluated: false,
	flagged: false,
};

/** A charge's id, for the states in D1 that name one. */
const CHARGE_ID = asTransactionId("3d2c1b0a-9f8e-4d7c-b6a5-4f3e2d1c0b9a");

/** An interview's id, for the states in D1 that name one. */
const INTERVIEW_ID = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** What D1 holds once candidate analysis is settled, and the candidate not yet invited. */
const ANALYZED: ApplicationFullState = {
	...NOTHING_DONE,
	charges: [{ id: newTransactionId(), stage: "analysis", status: "settled" }],
};

/** The key of an interview's final video, once built. */
const VIDEO = "applications/0b6f/interviews/screening/final.mp4";

/** What D1 holds once the screening interview is over, Clef answered and its video built, its charge settled. */
const INTERVIEWED: ApplicationFullState = {
	...ANALYZED,
	charges: [...ANALYZED.charges, { id: newTransactionId(), stage: "screening", status: "settled" }],
	screening: { status: "completed", id: INTERVIEW_ID, endReason: "covered", video: VIDEO },
	screeningEvaluated: true,
};

/**
 * What D1 holds of a screening interview over with its charge still pending, under CHARGE_ID: one the agent
 * ended before the run heard, one interrupted on its way out, or one Clef failed for good on.
 */
function buildEndedPending(endReason: InterviewEndReason): ApplicationFullState {
	return {
		...ANALYZED,
		charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "pending" }],
		screening: { status: "completed", id: INTERVIEW_ID, endReason, video: null },
	};
}

/** What D1 holds of an assessment assigned at this moment, not yet opened. */
function makeSubmissionAssigned(assignedAt: number): ApplicationFullState["submission"] {
	return {
		applicationId: newApplicationId(),
		assignedAt,
		openedAt: null,
		submittedAt: null,
		repositoryUrl: null,
		dormantAt: null,
	};
}

/** What D1 holds once the assessment is evaluated, its charge settled. */
const EVALUATED: ApplicationFullState = {
	...INTERVIEWED,
	charges: [
		...INTERVIEWED.charges,
		{ id: newTransactionId(), stage: "assessment", status: "settled" },
	],
	submission: {
		applicationId: newApplicationId(),
		assignedAt: 1,
		openedAt: 2,
		submittedAt: 3,
		repositoryUrl: "https://github.com/galal/rate-limiter",
		dormantAt: null,
	},
	assessmentEvaluated: true,
};

/** What D1 holds once the candidate left the technical interview, before it is evaluated. */
const TECHNICAL_ENDED_PENDING: ApplicationFullState = {
	...EVALUATED,
	charges: [...EVALUATED.charges, { id: CHARGE_ID, stage: "technical", status: "pending" }],
	technical: {
		status: "completed",
		id: INTERVIEW_ID,
		endReason: "candidate-left",
		video: null,
	},
};

/** The activities that only read or report, left out of the calls a test checks the order of. */
const UNRECORDED: ReadonlySet<string> = new Set([
	"readApplicationDbState",
	"saveProgress",
	"signalPhaseReached",
	"readPendingCharge",
]);

/** A charge as the ledger holds it: the stage's price set aside, pending. */
function heldCharge({ id, applicationId, stage }: Parameters<Activities["holdCharge"]>[0]) {
	return {
		id,
		orgId: ORG,
		kind: "charge",
		source: "system",
		status: "pending",
		amount: egp.zero.minus(PRICE_BY_STAGE[stage]).units,
		gateway: null,
		gatewayReference: null,
		actorId: null,
		note: null,
		jobId: JOB,
		applicationId,
		stage,
		createdAt: 1,
		resolvedAt: null,
	} satisfies Transaction;
}

/** What Sonnet's plan took, as the plan's activities report it. */
const PLAN_TOKENS = {
	inputTokens: 9_000,
	outputTokens: 3_000,
	cacheWriteTokens: 1_500,
	cacheReadTokens: 0,
};

/** Sonnet's answer, a plan that breaks no rule, as askForPlan or collectPlan reads it. */
const KEPT: PlanAnswer = { answer: plan(), failed: [], tokens: PLAN_TOKENS };

/** Sonnet's answer, a plan rejected for being generic. */
const REJECTED: PlanAnswer = {
	answer: plan(),
	failed: [{ key: "grounded", rationale: "The AI question is generic." }],
	tokens: PLAN_TOKENS,
};

/** Sonnet's answer about the repository, a plan that breaks no rule. */
const TECHNICAL_KEPT: TechnicalAnswer = { answer: buildPlan(), failed: [], tokens: PLAN_TOKENS };

/** Sonnet's answer about the repository, a plan that shows lines it did not read. */
const TECHNICAL_REJECTED: TechnicalAnswer = {
	answer: buildPlan(),
	failed: [{ key: "anchors", rationale: "src/gone.ts is not in the repository." }],
	tokens: PLAN_TOKENS,
};

/** What Haiku's summary took, as the summary's activities report it. */
const SUMMARY_TOKENS = {
	inputTokens: 9_000,
	outputTokens: 1_200,
	cacheWriteTokens: 0,
	cacheReadTokens: 0,
};

/** Haiku's summary of the CV, keeping every rule. */
const SUMMARY_KEPT: CheckedAnswer<SummaryAnswer> = {
	answer: {
		summary: { en: "Backend engineer at two fintechs.", ar: "the same, in Arabic" },
		checks: {},
	},
	failed: [],
	tokens: SUMMARY_TOKENS,
};

/** The item the stubbed profile actor returned, whole: kept as it is. */
const PROFILE_ITEM = { publicIdentifier: "galal-ahmed", followerCount: 812 };

/** The one item the stubbed posts actor returned: a post with no text, kept all the same. */
const POST_ITEM = { content: null, postedAt: { timestamp: 1 } };

/** The text the stubbed readPlanSources gives Sonnet to read. */
const PLAN_SOURCES = "# Job\n\nSenior Backend Engineer";

/** The promise, and what settles it. */
function signal(): { promise: Promise<void>; resolve: () => void } {
	let resolve = () => {};
	const promise = new Promise<void>((settle) => {
		resolve = settle;
	});
	return { promise, resolve };
}

/** Clef's answer about a screening call, as the stubbed judgeScreening gives it. */
async function answerAboutCall({
	applicationId,
}: Parameters<Activities["judgeScreening"]>[0]): Promise<Judgement> {
	const prompt = storage.applications.interviews.screening.prompts.evaluation.prompt(applicationId);
	return judged(screeningAnswers, prompt, TOKENS.screening);
}

/**
 * What Clef answers about each half of a technical interview: the best option of every question, so it
 * scores 100 at confidence 1 (scoring/technical.ts).
 */
const TECHNICAL_ANSWERS = {
	review: {
		understanding: { accurate: 1 },
		deliberateness: { deliberate: 1 },
		responsibility: { owns: 1 },
		change: { pinpoints: 1 },
	},
	coding: {
		correctness: { correct: 1 },
		efficiency: { optimal: 1 },
		complexity: { accurate: 1 },
		explanation: { clear: 1 },
		"edge-cases": { raised: 1 },
	},
};

/** The input tokens the stubbed judgeTechnical reports Clef read about each half. */
const TECHNICAL_TOKENS = { review: 21_000, coding: 24_000 };

/** What evaluating the technical interview sends Clef, a text per half. */
const TECHNICAL_EVALUATION = storage.applications.interviews.technical.prompts.evaluation;

/** Clef's answers about both halves of a technical interview, as the stubbed judgeTechnical gives them. */
async function answerAboutTechnical({
	applicationId,
}: Parameters<Activities["judgeTechnical"]>[0]): Promise<TechnicalJudgement> {
	return {
		review: judged(
			TECHNICAL_ANSWERS.review,
			TECHNICAL_EVALUATION.review.prompt(applicationId),
			TECHNICAL_TOKENS.review,
		),
		coding: judged(
			TECHNICAL_ANSWERS.coding,
			TECHNICAL_EVALUATION.coding.prompt(applicationId),
			TECHNICAL_TOKENS.coding,
		),
	};
}

/**
 * Every activity stubbed, none reaching a real service, with `overrides` for the test; the
 * calls each got, the application's run's in `calls` and its summaries' runs' in `summaryCalls`, as the
 * two run side by side, the analyses saved, the usage recorded, the charges held, settled and
 * cancelled, and the interviews' prompts and plans stored, and the interviews saved, ended and
 * expired and their evaluations, and the scores saved, and the assessment's assignments, emails, dormant
 * marks and evaluations are kept. `allSaved` settles once analysis is done, every report saved and what it
 * cost recorded, which is when a test may look; `paid` once the first charge is settled or cancelled;
 * `invited` once the interview is saved; `closed` once it is ended or expired. Clef answers about a
 * screening interview unless overridden, so a typical interview comes to rest at `evaluated`.
 */
function stub(overrides: Partial<Activities> = {}) {
	const calls: string[] = [];
	const summaryCalls: string[] = [];
	const standings: Parameters<Activities["saveProgress"]>[1][] = [];
	const reports: Parameters<Activities["signalPhaseReached"]>[0][] = [];
	const kept: Parameters<Activities["parseAndSaveLinkedin"]>[0][] = [];
	const saved: Analysis[] = [];
	const usage: ModelUsage[] = [];
	const scores: StageScore[] = [];
	const charges: { held: Transaction[]; settled: string[]; cancelled: string[] } = {
		held: [],
		settled: [],
		cancelled: [],
	};
	const interviews: {
		prompts: Parameters<Activities["storePlanPrompt"]>[0][];
		plans: Parameters<Activities["storePlan"]>[0][];
		saved: NewInterview[];
		emailed: string[];
		ended: Parameters<Activities["endInterview"]>[0][];
		dormant: Parameters<Activities["markInterviewDormant"]>[0][];
		reminded: Parameters<Activities["sendInterviewReminder"]>[0][];
		evaluations: InterviewEvaluation[];
		videos: Parameters<Activities["saveVideo"]>[0][];
	} = {
		prompts: [],
		plans: [],
		saved: [],
		emailed: [],
		ended: [],
		dormant: [],
		reminded: [],
		evaluations: [],
		videos: [],
	};
	/** What D1 holds of each interview, as the activities below read and write it. */
	const rows = new Map<string, InterviewWithProgress>();
	/** What LiveKit says of every room; null while it cannot be read. */
	const livekit: { room: Room | null } = { room: { status: "empty" } };
	const { promise: allSaved, resolve: settle } = signal();
	const { promise: paid, resolve: pay } = signal();
	const { promise: invited, resolve: invite } = signal();
	const { promise: closed, resolve: close } = signal();
	const assessment: {
		assigned: Parameters<Activities["assignAssessment"]>[0][];
		emails: AssessmentEmail[];
		dormant: Parameters<Activities["markAssessmentDormant"]>[0][];
		evaluations: AssessmentEvaluation[];
	} = { assigned: [], emails: [], dormant: [], evaluations: [] };
	const technical: { emailed: string[] } = { emailed: [] };
	const summaries: {
		prompts: Parameters<Activities["storeSummaryPrompt"]>[0][];
		saved: Parameters<Activities["saveSummary"]>[0][];
	} = { prompts: [], saved: [] };
	const activities: Activities = {
		...real,
		readApplicationDbState: async (applicationId) => ({ ...NOTHING_DONE, applicationId }),
		saveProgress: async (_applicationId, standing) => {
			standings.push(standing);
		},
		signalPhaseReached: async (report) => {
			reports.push(report);
			// As the job does: everyone analyzed moves on, and every submission is released (job/selection.ts).
			const released = report.phase.name === "assessment" && report.phase.sub === "submitted";
			if (report.phase.name !== "analysis" && !released) return;
			const run = env.client.workflow.getHandle(runIdOf(report.applicationId));
			await run.signal("advance", { from: report.phase });
		},
		holdCharge: async (args) => {
			const charge = heldCharge(args);
			charges.held.push(charge);
			return charge;
		},
		settleCharge: async (id) => {
			charges.settled.push(id);
			pay();
		},
		cancelCharge: async (id) => {
			charges.cancelled.push(id);
			pay();
		},
		loadApplication: async (applicationId) => applicant(applicationId),
		readCv: async () => cv,
		judgeCv: async ({ files }) => judged(cvAnswers, files.prompt, TOKENS.cv),
		scrapeLinkedinProfile: async () => PROFILE_ITEM,
		scrapeLinkedinPosts: async () => [POST_ITEM],
		scrapeLinkedinComments: async () => [],
		parseAndSaveLinkedin: async (scraped) => {
			kept.push(scraped);
			return {
				profile: profile(),
				posts: [{ text: "Shipped our payouts service", postedAt: 1 }],
				comments: [],
			};
		},
		judgeLinkedin: async ({ files }) => judged(answers, files.prompt, TOKENS.linkedin),
		readGithubProfile: async () => githubProfile(),
		pickGithubRepositories: async ({ files }) =>
			judged({ "pick-1": { skip: 0.1, relevant: 0.9 } }, files.prompt, TOKENS.pick),
		judgeGithubPullRequests: async ({ files }) =>
			judged({ "kind-1": { fix: 1 } }, files.prompt, TOKENS.pullRequests),
		readGithubRepository: async () => code(),
		judgeGithubRepository: async ({ files }) =>
			judged(repositoryAnswers, files.prompt, TOKENS.repository),
		saveAnalysis: async (analysis) => {
			saved.push(analysis);
		},
		saveScore: async (score) => {
			scores.push(score);
		},
		recordUsage: async (requests) => {
			usage.push(...requests);
			settle();
		},
		readPlanSources: async () => PLAN_SOURCES,
		storePlanPrompt: async (prompt) => {
			interviews.prompts.push(prompt);
		},
		askForPlan: async () => ({ kind: "answered", checked: KEPT }),
		collectPlan: async () => KEPT,
		storePlan: async (stored) => {
			interviews.plans.push(stored);
		},
		saveInterview: async (interview) => {
			interviews.saved.push(interview);
			rows.set(interview.id, buildInterviewRow(interview));
			// The join holds the charge, outside the run: here, the candidate joins as soon as invited.
			charges.held.push(
				heldCharge({
					id: newTransactionId(),
					applicationId: interview.applicationId,
					stage: interview.kind,
				}),
			);
			invite();
		},
		readPendingCharge: async ({ applicationId, stage }) => {
			const resolved = [...charges.settled, ...charges.cancelled];
			const pending = charges.held.find(
				(charge) => charge.stage === stage && !resolved.includes(charge.id),
			);
			if (pending !== undefined) return pending;
			// A run that starts from D1 finds the charge D1 already holds.
			if (resolved.includes(CHARGE_ID)) return null;
			return heldCharge({ id: CHARGE_ID, applicationId, stage });
		},
		sendInterviewInvitation: async ({ applicationId, kind }) => {
			if (kind === "screening") interviews.emailed.push(applicationId);
			else technical.emailed.push(applicationId);
		},
		endInterview: async (ended) => {
			interviews.ended.push(ended);
			const row = rows.get(ended.id);
			if (row?.status === "invited")
				rows.set(ended.id, {
					...row,
					status: "completed",
					endReason: ended.reason,
					endedAt: ended.endedAt,
				});
			close();
		},
		sendInterviewReminder: async (reminder) => {
			interviews.reminded.push(reminder);
		},
		readInterview: async (id) => rows.get(id) ?? null,
		readInterviewRoom: async () => {
			if (livekit.room === null)
				throw ApplicationFailure.nonRetryable("LiveKit is down", "LiveKitDown");
			return livekit.room;
		},
		endExpiredInterview: async ({ id, reason, endedAt }) => {
			const row = rows.get(id);
			if (row?.status !== "invited" || row.expiresAt > endedAt) return false;
			rows.set(id, { ...row, status: "completed", endReason: reason, endedAt });
			return true;
		},
		markInterviewDormant: async (dormant) => {
			const row = rows.get(dormant.id);
			if (row?.status !== "invited" || row.expiresAt > dormant.endedAt) return false;
			rows.set(dormant.id, { ...row, status: "dormant", endedAt: dormant.endedAt });
			interviews.dormant.push(dormant);
			close();
			return true;
		},
		markInterviewLeft: async ({ id, leftAt }) => {
			const row = rows.get(id);
			if (row !== undefined) rows.set(id, { ...row, leftAt });
		},
		readScreeningEvidence: async () => {
			const invitation = interviews.saved.find(({ kind }) => kind === "screening");
			const interviewId = invitation === undefined ? INTERVIEW_ID : invitation.id;
			return { interviewId, evidence: buildEvidence() };
		},
		judgeScreening: answerAboutCall,
		saveInterviewEvaluation: async (evaluation) => {
			interviews.evaluations.push(evaluation);
		},
		awaitRecordings: async () => {},
		planVideo: async () => SEGMENTS,
		storeSlate: async () => {},
		storeUserSlate: async () => {},
		renderSegment: async () => {},
		renderAudio: async () => {},
		composeVideo: async () => {},
		saveVideo: async (saved) => {
			interviews.videos.push(saved);
		},
		assignAssessment: async (assignment) => {
			assessment.assigned.push(assignment);
			return assignment.assignedAt;
		},
		sendAssessmentEmail: async ({ email }) => {
			assessment.emails.push(email);
		},
		markAssessmentDormant: async (dormant) => {
			assessment.dormant.push(dormant);
		},
		archiveRepository: async () => {},
		archiveIssuesAndPulls: async () => {},
		readSubmission: async () => submission(),
		judgeSubmission: async ({ applicationId }) =>
			judged(
				assessmentAnswers,
				storage.applications.assessment.prompts.evaluation.prompt(applicationId),
				TOKENS.assessment,
			),
		saveEvaluation: async (evaluation) => {
			assessment.evaluations.push(evaluation);
		},
		archiveHead: async () => true,
		readTechnicalPlanSources: async () => ({ message: PLAN_SOURCES, files: FILES }),
		askForTechnicalPlan: async () => ({ kind: "answered", checked: TECHNICAL_KEPT }),
		collectTechnicalPlan: async () => TECHNICAL_KEPT,
		readTechnicalEvidence: async () => {
			const invitation = interviews.saved.find(({ kind }) => kind === "technical");
			const interviewId = invitation === undefined ? INTERVIEW_ID : invitation.id;
			return { interviewId, evidence: buildTechnicalEvidence() };
		},
		judgeTechnical: answerAboutTechnical,
		storeSummaryPrompt: async (stored) => {
			summaries.prompts.push(stored);
		},
		readCvSummarySources: async () => null,
		askForCvSummary: async () => ({ kind: "answered", checked: SUMMARY_KEPT }),
		collectCvSummary: async () => SUMMARY_KEPT,
		readLinkedinSummarySources: async () => null,
		askForLinkedinSummary: async () => ({ kind: "answered", checked: SUMMARY_KEPT }),
		collectLinkedinSummary: async () => SUMMARY_KEPT,
		readGithubSummarySources: async () => null,
		askForGithubSummary: async () => ({ kind: "answered", checked: SUMMARY_KEPT }),
		collectGithubSummary: async () => SUMMARY_KEPT,
		readScreeningSummarySources: async () => null,
		askForScreeningSummary: async () => ({ kind: "answered", checked: SUMMARY_KEPT }),
		collectScreeningSummary: async () => SUMMARY_KEPT,
		readTechnicalSummarySources: async () => null,
		askForTechnicalSummary: async () => ({ kind: "answered", checked: SUMMARY_KEPT }),
		collectTechnicalSummary: async () => SUMMARY_KEPT,
		readAssessmentSummarySources: async () => null,
		askForAssessmentSummary: async () => ({ kind: "answered", checked: SUMMARY_KEPT }),
		collectAssessmentSummary: async () => SUMMARY_KEPT,
		saveSummary: async (written) => {
			summaries.saved.push(written);
		},
		...overrides,
	};
	const recorded = Object.fromEntries(
		Object.entries(activities).map(([name, activity]) => [
			name,
			(...args: unknown[]) => {
				/** Listed under the run that made it, as a summary's run goes on beside the application's. */
				const summarizing = Context.current().info.workflowType === SUMMARY_WORKFLOW;
				const listed = summarizing ? summaryCalls : calls;
				// Neither is the stage's own work, so `calls` lists only what the run does for the candidate.
				if (!UNRECORDED.has(name)) listed.push(name);
				return Reflect.apply(activity, undefined, args);
			},
		]),
	);
	return {
		activities: recorded,
		calls,
		summaryCalls,
		standings,
		reports,
		kept,
		saved,
		usage,
		scores,
		charges,
		interviews,
		rows,
		livekit,
		assessment,
		technical,
		summaries,
		allSaved,
		paid,
		invited,
		closed,
	};
}

/** An interview's row as D1 holds it once invited: one must question left, nobody having joined. */
function buildInterviewRow({
	id,
	applicationId,
	kind,
	plan,
	invitedAt,
	expiresAt,
}: Pick<
	NewInterview,
	"id" | "applicationId" | "kind" | "plan" | "invitedAt" | "expiresAt"
>): InterviewWithProgress {
	return {
		id,
		applicationId,
		kind,
		status: "invited",
		plan,
		invitedAt,
		expiresAt,
		openedAt: null,
		joinedAt: null,
		rejoinedAt: null,
		startedAt: null,
		leftAt: null,
		endedAt: null,
		endReason: null,
		video: null,
		mustLeft: 1,
		talkedMs: 0,
	};
}

/** Changes what D1 holds of an interview, as web and the agent write to it behind the run's back. */
function changeRow(
	stubbed: Pick<ReturnType<typeof stub>, "rows">,
	id: InterviewId,
	change: Partial<InterviewWithProgress>,
): void {
	const row = stubbed.rows.get(id);
	if (row === undefined) throw new Error(`No interview ${id}`);
	stubbed.rows.set(id, { ...row, ...change });
}

/** The agent ends the interview, as tools.ts does: D1 first, then it tells the run to look. */
async function endAsAgent(
	handle: Awaited<ReturnType<typeof start>>,
	stubbed: Pick<ReturnType<typeof stub>, "rows">,
	interviewId: InterviewId,
): Promise<void> {
	changeRow(stubbed, interviewId, { status: "completed", endReason: "covered", endedAt: 1 });
	await handle.signal("interview-changed", { interviewId });
}

/** The interview first saved in this run; throws before there is one. */
function findSaved(stubbed: Pick<ReturnType<typeof stub>, "interviews">): NewInterview {
	const saved = stubbed.interviews.saved.at(0);
	if (saved === undefined) throw new Error("the interview should be saved");
	return saved;
}

/** An hour, in ms. */
const HOUR_MS = 3_600_000;

/** How long a test that looks many times may take, in ms: each look is a few activities. */
const SLOW_TEST_MS = 180_000;

/** The test's interview as D1 holds it once invited at `invitedAt`, open for a week. */
function buildRowInvited(invitedAt: number): InterviewWithProgress {
	return buildInterviewRow({
		id: INTERVIEW_ID,
		applicationId: newApplicationId(),
		kind: "screening",
		plan: "plan.json",
		invitedAt,
		expiresAt: invitedAt + WEEK_MS,
	});
}

/** Analysis's calls: those up to the settling of candidate analysis's charge. */
function analysisCalls(calls: readonly string[]): string[] {
	return calls.slice(0, calls.indexOf("settleCharge") + 1);
}

/** The charges held for one stage. */
function heldFor(charges: { held: readonly Transaction[] }, stage: Stage): Transaction[] {
	return charges.held.filter((charge) => charge.stage === stage);
}

/**
 * Runs the application workflow on a worker with these activities, reached as web reaches it:
 * signalWithStart with `first`, a signal and its payload. `check` runs once it is started; the
 * run is then ended (`endRun`).
 */
async function run(
	activities: object,
	first: Signalled,
	check: (handle: Awaited<ReturnType<typeof start>>) => Promise<void>,
) {
	await runWorkers(activities, async () => {
		const handle = await start(first);
		await check(handle);
		await endRun(handle);
	});
}

/**
 * Ends a run a test is done with, unless it ended itself, once every summary it started has ended. A
 * run, or a summary's, left with an activity in flight keeps the test server from skipping time for
 * every later test, so its last activity is let finish first, and each summary's run, which outlives
 * it, too.
 */
async function endRun(
	handle: Pick<WorkflowHandle, "describe" | "fetchHistory" | "terminate">,
): Promise<void> {
	const { status } = await handle.describe();
	const running = status.name === "RUNNING";
	if (running) await idle(handle);
	await awaitSummaries(handle);
	if (running) await handle.terminate("the test is done");
}

/**
 * Waits until every summary the run started has ended, and gives their workflows' ids, sorted, as the
 * server records them started in whatever order they start. Read from the run's history, not asked of
 * the run (AGENTS.md, "Temporal"):
 *   analysis paid for → [main:summary-0b6f…-cv, main:summary-0b6f…-github, main:summary-0b6f…-linkedin]
 *   nothing evaluated → []
 */
async function awaitSummaries(
	handle: Pick<Awaited<ReturnType<typeof start>>, "fetchHistory">,
): Promise<string[]> {
	const history = await handle.fetchHistory();
	const summaryIds = (history.events ?? []).flatMap((event) => {
		const started = event.childWorkflowExecutionStartedEventAttributes?.workflowExecution;
		if (typeof started?.workflowId !== "string") return [];
		return [started.workflowId];
	});
	await Promise.all(summaryIds.map(awaitEnded));
	return summaryIds.toSorted();
}

/**
 * Waits until the workflow under this id has ended, reading its status in real time: awaiting its
 * result would let the test server skip time, and the run that started it move on meanwhile.
 */
async function awaitEnded(workflowId: string): Promise<void> {
	const handle = env.client.workflow.getHandle(workflowId);
	for (let poll = 0; poll < POLLS; poll++) {
		const { status } = await handle.describe();
		if (status.name !== "RUNNING") return;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	throw new Error(`${workflowId} never ended`);
}

/** Runs `check` with a worker on the workflows' queue and one on the media queue. */
async function runWorkers(activities: object, check: () => Promise<void>): Promise<void> {
	const worker = await Worker.create({
		connection: env.nativeConnection,
		taskQueue: TASK_QUEUE,
		workflowBundle: { code: bundle },
		activities,
	});
	const media = await Worker.create({
		connection: env.nativeConnection,
		taskQueue: MEDIA_TASK_QUEUE,
		activities,
	});
	await worker.runUntil(() => media.runUntil(check));
}

/**
 * An event as a test sends it: its signal, and the payload on it, as @xhire/workflows/client
 * sends them, the workflow checking the payload against the signal's schema:
 *   ["assessment-opened", { openedAt: 1761600000000 }]
 */
type Signalled = readonly [signal: ApplicationSignal, payload: unknown];

/** The candidate applied: the event most runs start with. */
const APPLIED: Signalled = ["applied", {}];

/** Nothing happened: the event that starts a run after one was terminated. */
const RESUME: Signalled = ["resume", {}];

/** The advance the job sends for a candidate it saw analyzed. */
const FROM_ANALYZED = { from: { name: "analysis", sub: "analyzed" } };

/** The advance the job sends for a candidate it saw evaluated on the screening interview. */
const FROM_SCREENED = { from: { name: "screening", sub: "evaluated" } };

/** The advance the job sends for a candidate it saw evaluated on the assessment. */
const FROM_EVALUATED = { from: { name: "assessment", sub: "evaluated" } };

/**
 * The application's run, on main's deployment, as @xhire/workflows/client names it:
 *   0b6f2c9e-… → main:application-0b6f2c9e-…
 */
function runIdOf(applicationId: ApplicationId): string {
	return buildDeploymentWorkflowId("main", applicationWorkflowId(applicationId));
}

/** The application a run is of, from its workflow's id: main:application-0b6f2c9e-… → 0b6f2c9e-…. */
function applicationOf(handle: { workflowId: string }): ApplicationId {
	const prefix = buildDeploymentWorkflowId("main", `${APPLICATION_WORKFLOW}-`);
	return ApplicationIdSchema.parse(handle.workflowId.replace(prefix, ""));
}

/** signalWithStart, as @xhire/workflows/client sends it over the HTTP API. */
function start([signal, payload]: Signalled, applicationId: ApplicationId = newApplicationId()) {
	return startAs(runIdOf(applicationId), [signal, payload], applicationId);
}

/** signalWithStart under this workflow id: a run's own, or one no deployment of ours names. */
function startAs(
	workflowId: string,
	[signal, payload]: Signalled,
	applicationId: ApplicationId = newApplicationId(),
) {
	return env.client.workflow.signalWithStart(APPLICATION_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId,
		args: [{ applicationId }],
		signal,
		signalArgs: [payload],
	});
}

/** How far `skipUntil` moves the test server's clock on each time. */
const SKIP = "1 hour";

/** How many times at most `skipUntil` moves it. */
const SKIPS = 20;

/**
 * Moves the test server's clock on, an hour at a time, until `promise` settles, past the waits
 * between an activity's retries. Each retry is set only once the attempt before has failed, so
 * one skip may not reach them all.
 */
async function skipUntil(promise: Promise<void>): Promise<void> {
	let settled = false;
	void promise.then(() => {
		settled = true;
	});
	for (let skip = 0; skip < SKIPS && !settled; skip++) await env.sleep(SKIP);
	await promise;
}

/** How long GitHub's rate limit lasts in the cool-down test, in ms: half an hour. */
const HALF_HOUR_MS = 30 * 60 * 1000;

/** A second, in ms. */
const SECOND_MS = 1000;

/** How much shorter than the limit the workflow's timer may be, in seconds: the read's own time. */
const CLOCK_SLACK_S = 60;

/** How often `idle` reads the run's history, and `awaitEnded` a workflow's status, in ms. */
const POLL_MS = 50;

/** How many times at most each reads it: 100 × 50 ms = 5 s of real time. */
const POLLS = 100;

/** A run's history, as Temporal's client gives it. */
type History = Awaited<ReturnType<Awaited<ReturnType<typeof start>>["fetchHistory"]>>;

/** One event of a run's history. */
type HistoryEvent = NonNullable<History["events"]>[number];

/** The ids of the history's events of one kind, in order. */
function ids(history: History, kind: (event: HistoryEvent) => unknown): number[] {
	return (history.events ?? [])
		.filter((event) => kind(event))
		.map(({ eventId }) => Number(eventId));
}

/**
 * Whether the run has gone idle within POLLS reads of its history: every signal handled by a
 * completed workflow task, and nothing pending, neither an activity nor a workflow task.
 * Read from history, not asked of the run: no query (AGENTS.md, "Temporal").
 */
async function idle(
	handle: Pick<Awaited<ReturnType<typeof start>>, "fetchHistory">,
): Promise<boolean> {
	for (let poll = 0; poll < POLLS; poll++) {
		const history = await handle.fetchHistory();
		const signals = ids(history, (event) => event.workflowExecutionSignaledEventAttributes);
		const tasksScheduled = ids(history, (event) => event.workflowTaskScheduledEventAttributes);
		const tasksCompleted = ids(history, (event) => event.workflowTaskCompletedEventAttributes);
		const activities = ids(history, (event) => event.activityTaskScheduledEventAttributes);
		const closed = ids(
			history,
			(event) =>
				event.activityTaskCompletedEventAttributes ?? event.activityTaskFailedEventAttributes,
		);
		const handled = (tasksCompleted.at(-1) ?? 0) > (signals.at(-1) ?? 0);
		const pending =
			tasksScheduled.length > tasksCompleted.length || activities.length > closed.length;
		if (handled && !pending) return true;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	return false;
}

describe("the application workflow", () => {
	it("analyzes the CV, the LinkedIn and the GitHub once the candidate applies, and saves each report", async () => {
		const { activities, calls, saved, allSaved } = stub();

		await run(activities, APPLIED, async (handle) => {
			await allSaved;
			expect(await idle(handle)).toBe(true);
		});

		expect(saved).toHaveLength(SOURCES);
		expect(saved).toContainEqual(
			expect.objectContaining({
				source: "linkedin",
				version: LINKEDIN_VERSION,
				report: expect.anything(),
			}),
		);
		expect(report(saved, "linkedin")).toMatchObject({
			skipped: null,
			answers,
			prompt: promptAt("analysis/prompts/linkedin"),
		});
		expect(report(saved, "cv")).toEqual({
			skipped: null,
			answers: cvAnswers,
			prompt: promptAt("analysis/prompts/cv"),
		});
		expect(report(saved, "github")).toMatchObject({ skipped: null });
		// Candidate analysis is held first, then the application and the CV are read. The CV and
		// GitHub are then analyzed side by side with LinkedIn, whose profile is read, then its
		// posts; its comments are skipped. The charge is settled last.
		expect(calls.slice(0, 3)).toEqual(["holdCharge", "loadApplication", "readCv"]);
		const linkedin = analysisCalls(calls)
			.slice(3)
			.filter((name) => !CV_ACTIVITIES.has(name) && !GITHUB_ACTIVITIES.has(name));
		expect(linkedin.slice(0, 2)).toEqual(["scrapeLinkedinProfile", "scrapeLinkedinPosts"]);
		expect(linkedin.slice(2)).toEqual([
			"parseAndSaveLinkedin",
			"judgeLinkedin",
			"saveAnalysis",
			"saveAnalysis",
			"saveAnalysis",
			"saveScore",
			"recordUsage",
			"settleCharge",
		]);
		expect(calls.indexOf("judgeCv")).toBeLessThan(calls.indexOf("saveAnalysis"));
		expect(calls.indexOf("judgeGithubRepository")).toBeLessThan(calls.indexOf("saveAnalysis"));
	});

	it("gives Clef the CV to compare the LinkedIn with", async () => {
		const compared: unknown[] = [];
		const { activities, allSaved } = stub({
			judgeLinkedin: async (input) => {
				compared.push(input.cv);
				return judged(answers, input.files.prompt, TOKENS.linkedin);
			},
		});

		await run(activities, APPLIED, () => allSaved);

		expect(compared).toEqual([cv]);
	});

	it("reports a CV that cannot be read, asking Clef nothing of it, and goes on", async () => {
		const compared: unknown[] = [];
		const { activities, calls, saved, allSaved } = stub({
			readCv: async () => null,
			judgeLinkedin: async (input) => {
				compared.push(input.cv);
				return { answers: {}, prompt: null, request: null };
			},
		});

		await run(activities, APPLIED, () => allSaved);

		expect(report(saved, "cv")).toEqual({ skipped: "unreadable", answers: {}, prompt: null });
		expect(calls).not.toContain("judgeCv");
		expect(compared).toEqual([null]);
	});

	it("reports a CV with no text, such as a scan, asking Clef nothing of it", async () => {
		const { activities, calls, saved, allSaved } = stub({ readCv: async () => document("") });

		await run(activities, APPLIED, () => allSaved);

		expect(report(saved, "cv")).toEqual({ skipped: "empty", answers: {}, prompt: null });
		expect(calls).not.toContain("judgeCv");
	});

	it("saves where it stands at each change, and only then", async () => {
		const { activities, standings, invited } = stub();

		await run(activities, APPLIED, async (handle) => {
			await handle.signal("applied", {});
			await invited;
			expect(await idle(handle)).toBe(true);
		});

		expect(standings).toEqual([
			{ stage: "analysis", state: "reading" },
			{ stage: "analysis", state: "analyzed" },
			{ stage: "screening", state: "inviting" },
			{ stage: "screening", state: "invited" },
		]);
	});

	it("analyzes once however many times applied arrives", async () => {
		const { activities, saved, allSaved } = stub();

		await run(activities, APPLIED, async (handle) => {
			await handle.signal("applied", {});
			await allSaved;
			expect(await idle(handle)).toBe(true);
			await handle.signal("applied", {});
			expect(await idle(handle)).toBe(true);
		});

		expect(saved).toHaveLength(SOURCES);
	});

	it("reports a candidate with no LinkedIn, scraping nothing", async () => {
		const { activities, calls, saved, paid } = stub({
			loadApplication: async (applicationId) =>
				applicant(applicationId, { linkedinUsername: null }),
		});

		await run(activities, APPLIED, () => paid);

		expect(report(saved, "linkedin")).toEqual({
			skipped: "no-linkedin",
			flags: [],
			recommendations: [],
			answers: {},
			prompt: null,
		});
		expect(analysisCalls(calls).filter((name) => !GITHUB_ACTIVITIES.has(name))).toEqual([
			"holdCharge",
			"loadApplication",
			"readCv",
			"judgeCv",
			"saveAnalysis",
			"saveAnalysis",
			"saveAnalysis",
			"saveScore",
			"recordUsage",
			"settleCharge",
		]);
	});

	it("reports a profile that cannot be read, asking Clef nothing of it", async () => {
		const { activities, calls, saved, allSaved } = stub({
			scrapeLinkedinProfile: async () => null,
		});

		await run(activities, APPLIED, () => allSaved);

		expect(report(saved, "linkedin")).toMatchObject({ skipped: "unreadable" });
		expect(calls).not.toContain("judgeLinkedin");
		expect(calls).not.toContain("parseAndSaveLinkedin");
	});

	it("hands what the actors returned to parseAndSaveLinkedin, whole, before asking Clef", async () => {
		const { activities, kept, allSaved } = stub();

		await run(activities, APPLIED, () => allSaved);

		expect(kept).toEqual([
			{
				applicationId: expect.any(String),
				fetchedAt: expect.any(Number),
				profile: PROFILE_ITEM,
				posts: [POST_ITEM],
				comments: [],
			},
		]);
	});

	it("keeps what was read even when Clef cannot be asked", async () => {
		const { activities, calls, kept } = stub({
			judgeLinkedin: async () => {
				throw ApplicationFailure.nonRetryable("Clef is down", "ClefRequestRejected");
			},
		});

		// The refusal ends the run, so the test waits for its end, failed as it is.
		await run(activities, APPLIED, async (handle) => {
			await safe(handle.result());
		});

		expect(kept).toHaveLength(1);
		expect(calls.indexOf("parseAndSaveLinkedin")).toBeLessThan(calls.indexOf("judgeLinkedin"));
	});

	it("reports the GitHub: its levels, the pick, each picked repository, and its pull requests", async () => {
		const { activities, saved, allSaved } = stub();

		await run(activities, APPLIED, () => allSaved);

		const { body: _, ...merged } = pullRequest();
		expect(report(saved, "github")).toEqual({
			skipped: null,
			activity: {
				year: { level: "weekly", activeDays: 53, contributions: 53 },
				halfYear: { level: "weekly", activeDays: 26, contributions: 26 },
			},
			pick: {
				repositories: ["ledger"],
				answers: { "pick-1": { skip: 0.1, relevant: 0.9 } },
				prompt: promptAt("analysis/prompts/github/pick"),
			},
			repositories: [
				{
					name: "ledger",
					url: "https://github.com/galal/ledger",
					summary: treeSummary(),
					conventional: { level: "too-few", commits: 2, conventional: 2 },
					commits: 12,
					answers: repositoryAnswers,
					prompt: promptAt("analysis/prompts/github/repositories/ledger"),
				},
			],
			openSource: {
				level: "occasional",
				pullRequestCount: 1,
				mergedCount: 1,
				issueCount: 0,
				pullRequests: [merged],
				issues: [],
				answers: { "kind-1": { fix: 1 } },
				prompt: promptAt("analysis/prompts/github/pull-requests"),
			},
		});
		expect(saved).toContainEqual(
			expect.objectContaining({ source: "github", version: GITHUB_VERSION }),
		);
	});

	it("reads closely only what Clef picks, and drops a repository gone since", async () => {
		const read: string[] = [];
		const { activities, calls, saved, allSaved } = stub({
			readGithubProfile: async () =>
				githubProfile({
					repositories: [
						repository({ name: "dotfiles" }),
						repository({ name: "ledger" }),
						repository({ name: "gone" }),
					],
				}),
			pickGithubRepositories: async ({ files }) =>
				judged(
					{
						"pick-1": { skip: 0.9, interesting: 0.1 },
						"pick-2": { skip: 0.1, relevant: 0.9 },
						"pick-3": { skip: 0.2, interesting: 0.8 },
					},
					files.prompt,
					TOKENS.pick,
				),
			readGithubRepository: async ({ name }) => {
				read.push(name);
				return name === "gone" ? null : code({ name });
			},
		});

		await run(activities, APPLIED, () => allSaved);

		expect(read.toSorted()).toEqual(["gone", "ledger"]);
		expect(calls.filter((name) => name === "judgeGithubRepository")).toHaveLength(1);
		const github = report(saved, "github");
		expect(github).toMatchObject({ repositories: [{ name: "ledger" }] });
	});

	it("reads every picked repository from GitHub at once", async () => {
		let reading = 0;
		let most = 0;
		const { activities, saved, allSaved } = stub({
			readGithubProfile: async () =>
				githubProfile({
					repositories: [repository({ name: "ledger" }), repository({ name: "payouts" })],
				}),
			pickGithubRepositories: async ({ files }) =>
				judged(
					{ "pick-1": { relevant: 0.9, skip: 0.1 }, "pick-2": { relevant: 0.8, skip: 0.2 } },
					files.prompt,
					TOKENS.pick,
				),
			readGithubRepository: async ({ name }) => {
				reading += 1;
				most = Math.max(most, reading);
				// Long enough for the second read to start while the first is still under way.
				await new Promise((resolve) => setTimeout(resolve, 20));
				reading -= 1;
				return code({ name });
			},
		});

		await run(activities, APPLIED, () => allSaved);

		expect(most).toBe(2);
		expect(report(saved, "github")).toMatchObject({
			repositories: [{ name: "ledger" }, { name: "payouts" }],
		});
	});

	it("cools down until GitHub's rate limit resets, then reads on", async () => {
		let reads = 0;
		let timers: string[] = [];
		const { activities, saved, allSaved } = stub({
			readGithubRepository: async ({ name }) => {
				reads += 1;
				// The first read finds the hour's requests spent, until half an hour after it was
				// scheduled, by the test server's clock, which the workflow keeps.
				if (reads === 1) {
					const now = Context.current().info.currentAttemptScheduledTimestampMs;
					throw ApplicationFailure.nonRetryable(
						"GitHub's rate limit was reached",
						"GithubRateLimited",
						now + HALF_HOUR_MS,
					);
				}
				return code({ name });
			},
		});

		await run(activities, APPLIED, async (handle) => {
			await skipUntil(allSaved);
			const history = await handle.fetchHistory();
			timers = (history.events ?? []).flatMap((event) => {
				const timeout = event.timerStartedEventAttributes?.startToFireTimeout?.seconds;
				return timeout === undefined || timeout === null ? [] : [String(timeout)];
			});
		});

		expect(reads).toBe(2);
		// The first timer is the cool-down: half an hour, less the moments between scheduling the
		// read and its failure. (The invitation's week comes after.)
		const coolDown = Number(timers.at(0));
		expect(coolDown).toBeGreaterThan(HALF_HOUR_MS / SECOND_MS - CLOCK_SLACK_S);
		expect(coolDown).toBeLessThanOrEqual(HALF_HOUR_MS / SECOND_MS);
		expect(report(saved, "github")).toMatchObject({ repositories: [expect.anything()] });
	});

	it("reports a candidate with no GitHub, or a username naming no user, reading nothing more", async () => {
		const none = stub({
			loadApplication: async (applicationId) => applicant(applicationId, { githubUsername: null }),
		});
		await run(none.activities, APPLIED, () => none.allSaved);

		const empty = { activity: null, pick: null, repositories: [], openSource: null };
		expect(report(none.saved, "github")).toEqual({ skipped: "no-github", ...empty });
		expect(none.calls.filter((name) => GITHUB_ACTIVITIES.has(name))).toEqual([]);

		const unknown = stub({ readGithubProfile: async () => null });
		await run(unknown.activities, APPLIED, () => unknown.allSaved);

		expect(report(unknown.saved, "github")).toEqual({ skipped: "unreadable", ...empty });
		expect(unknown.calls.filter((name) => GITHUB_ACTIVITIES.has(name))).toEqual([
			"readGithubProfile",
		]);
	});

	it("records what each request to a model cost, priced from the price list, once", async () => {
		const { activities, calls, usage, paid } = stub();

		await run(activities, APPLIED, () => paid);

		/** A Clef request of analysis, as the workflow records it. */
		const clef = (task: string, path: string, inputTokens: number) => ({
			id: expect.stringMatching(/^[0-9a-f-]{36}$/),
			orgId: ORG,
			jobId: JOB,
			applicationId: expect.stringMatching(/^[0-9a-f-]{36}$/),
			sessionId: null,
			phase: "analysis",
			task,
			provider: "cloudflare",
			model: "clef",
			mode: "direct",
			inputTokens,
			outputTokens: 0,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			audioMs: 0,
			characters: 0,
			inputPrice: pricesFor("clef").input,
			outputPrice: 0,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			audioPrice: 0,
			characterPrice: 0,
			costUsd: (inputTokens * pricesFor("clef").input) / 1_000_000,
			prompt: promptAt(`analysis/prompts/${path}`),
			createdAt: expect.any(Number),
		});
		const analysis = usage.filter(({ phase }) => phase === "analysis");
		expect(analysis).toEqual([
			clef("linkedin", "linkedin", TOKENS.linkedin),
			clef("cv", "cv", TOKENS.cv),
			clef("github-pick", "github/pick", TOKENS.pick),
			clef("github-pull-requests", "github/pull-requests", TOKENS.pullRequests),
			clef("github-repository", "github/repositories/ledger", TOKENS.repository),
		]);
		expect(new Set(usage.map(({ id }) => id)).size).toBe(usage.length);
		const analyzed = analysisCalls(calls);
		expect(analyzed.filter((name) => name === "recordUsage")).toHaveLength(1);
		// Recorded last of analysis's work, before its charge is settled.
		expect(analyzed.slice(-2)).toEqual(["recordUsage", "settleCharge"]);
	});

	it("records nothing for a source Clef was not asked about", async () => {
		const { activities, usage, allSaved } = stub({
			loadApplication: async (applicationId) =>
				applicant(applicationId, { linkedinUsername: null, githubUsername: null }),
			readCv: async () => null,
		});

		await run(activities, APPLIED, () => allSaved);

		expect(usage.filter(({ phase }) => phase === "analysis")).toEqual([]);
	});

	it("ignores an event it cannot read, and stays where D1 says it stands", async () => {
		const stubbed = stub();
		const invitedAt = await env.currentTimeMs();
		stubbed.rows.set(INTERVIEW_ID, buildRowInvited(invitedAt));
		const dbState: ApplicationFullState = {
			...ANALYZED,
			charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "pending" }],
			screening: {
				status: "invited",
				id: INTERVIEW_ID,
				invitedAt,
				startedAt: null,
				leftAt: null,
			},
		};

		// On `interview-changed`'s own signal, but with a field no event has: the schema refuses it.
		const unreadable: Signalled = ["interview-changed", { interviewId: INTERVIEW_ID, hired: true }];
		await runFrom(dbState, stubbed.activities, unreadable, async (handle) => {
			expect(await idle(handle)).toBe(true);
			// The one look a fresh run takes, and none for the event.
			expect(stubbed.calls).toEqual(["readInterview", "readInterviewRoom"]);
		});
	});
});

/** The keys of the CV summary's files, as the workflow names them. */
const CV_SUMMARY_KEYS = storage.applications.analysis.prompts.summary.cv;

/** What the stubbed readCvSummarySources reads: what Clef answered. */
const CV_SUMMARY_SOURCES = { clefAnswers: cvAnswers };

/** What the stubbed readAssessmentSummarySources reads, for the message it renders. */
const ASSESSMENT_SUMMARY_SOURCES: AssessmentSummarySources = {
	clefQuestions: {},
	clefAnswers: {},
	counts: {
		files: { read: 2, unread: 0 },
		commits: { total: 2, conventional: { level: "too-few", commits: 2, conventional: 2 } },
		pullRequests: { total: 1, merged: 1 },
		issues: { total: 1, closed: 0 },
	},
};

/** What the stubbed readScreeningSummarySources reads, for the message it renders. */
const SCREENING_SUMMARY_SOURCES: ScreeningSummarySources = {
	clefQuestions: {},
	clefAnswers: {},
	measures: {
		reason: "covered",
		must: { done: 1, total: 2 },
		talkedMs: 540_000,
		transcripts: { read: 1, lost: 0 },
	},
};

/**
 * What the stubbed readTechnicalSummarySources reads: the assessment review judged, the DSA question not
 * reached.
 */
const TECHNICAL_SUMMARY_SOURCES: TechnicalSummarySources = {
	clefQuestions: { assessmentReview: {}, dsaQuestion: null },
	clefAnswers: {},
	measures: {
		reason: "candidate-left",
		must: { done: 2, total: 3 },
		talkedMs: 1_500_000,
		transcripts: { read: 1, lost: 0 },
		handover: false,
		approaches: [],
	},
};

/** The summaries' ids of one application's sources, sorted, as `awaitSummaries` gives them. */
function analysisSummaryIds(applicationId: ApplicationId): string[] {
	return ANALYSIS_SOURCES.map((subject) =>
		summaryWorkflowId({ deployment: "main", applicationId, subject }),
	).toSorted();
}

/**
 * A summary's answer, held back until the test releases it: a batch not yet ended, which the candidate's
 * run must not wait for. `ask` stands in for any stage's ask; `asked` settles once it is asked.
 */
function holdSummary() {
	const { promise: asked, resolve: tell } = signal();
	const { promise: released, resolve: release } = signal();
	const ask: Activities["askForCvSummary"] = async () => {
		tell();
		await released;
		return { kind: "answered", checked: SUMMARY_KEPT };
	};
	return { ask, asked, release };
}

/** The workflow ids a run's history says it could not start a child under, as one was running. */
async function refusedStarts(handle: Awaited<ReturnType<typeof start>>): Promise<string[]> {
	const history = await handle.fetchHistory();
	return (history.events ?? []).flatMap((event) => {
		const failed = event.startChildWorkflowExecutionFailedEventAttributes;
		if (typeof failed?.workflowId !== "string") return [];
		return [failed.workflowId];
	});
}

describe("the analysis's summaries", () => {
	it("starts each source's summary once analysis is paid for, and tells the job without waiting for them", async () => {
		const held = holdSummary();
		const { activities, calls, summaryCalls, summaries, usage, reports, invited } = stub({
			readCvSummarySources: async () => CV_SUMMARY_SOURCES,
			askForCvSummary: held.ask,
		});

		await run(activities, APPLIED, async (handle) => {
			const applicationId = applicationOf(handle);
			await held.asked;
			await invited;

			// The job heard, and moved them on, with the CV's summary still unanswered.
			expect(reports.at(0)?.phase).toEqual({ name: "analysis", sub: "analyzed" });
			expect(summaries.saved).toEqual([]);

			held.release();
			expect(await awaitSummaries(handle)).toEqual(analysisSummaryIds(applicationId));
			expect(summaries.saved).toEqual([
				{
					applicationId,
					subject: "cv",
					answer: SUMMARY_KEPT.answer,
					answerKey: CV_SUMMARY_KEYS.answer(applicationId),
					createdAt: expect.any(Number),
				},
			]);
		});

		expect(calls.filter((name) => name.includes("Summary"))).toEqual([]);
		expect(summaryCalls.toSorted()).toEqual(
			[
				"readLinkedinSummarySources",
				"readCvSummarySources",
				"readGithubSummarySources",
				"loadApplication",
				"storeSummaryPrompt",
				"askForCvSummary",
				"recordUsage",
				"saveSummary",
			].toSorted(),
		);
		expect(usage).toContainEqual(
			expect.objectContaining({ phase: "analysis", task: "cv-summary", mode: "direct" }),
		);
	});

	it("starts each summary once, as replaying its history starts none", async () => {
		const { activities, invited } = stub({
			readCvSummarySources: async () => CV_SUMMARY_SOURCES,
		});

		await run(activities, APPLIED, async (handle) => {
			await invited;
			expect(await idle(handle)).toBe(true);
			const history = await handle.fetchHistory();

			// Replay fails on any command the history does not hold, such as a summary started again. It
			// runs under the run's own id, which names the deployment the summaries start on.
			await Worker.runReplayHistory(
				{ workflowBundle: { code: bundle } },
				history,
				handle.workflowId,
			);
			expect(await awaitSummaries(handle)).toEqual(analysisSummaryIds(applicationOf(handle)));
		});
	});

	it("leaves a summary already being written to finish, writing it once, and moves the candidate on", async () => {
		const held = holdSummary();
		const { activities, summaryCalls, summaries, reports, invited } = stub({
			readCvSummarySources: async () => CV_SUMMARY_SOURCES,
			askForCvSummary: held.ask,
		});
		const applicationId = newApplicationId();
		const cvSummaryId = summaryWorkflowId({ deployment: "main", applicationId, subject: "cv" });

		await runWorkers(activities, async () => {
			/** The CV's summary, already being written as the run comes to start it: a rewound stage's. */
			await env.client.workflow.start(SUMMARY_WORKFLOW, {
				taskQueue: TASK_QUEUE,
				workflowId: cvSummaryId,
				args: [{ applicationId, subject: "cv" }],
			});
			await held.asked;
			const handle = await start(APPLIED, applicationId);
			await invited;

			expect(reports.at(0)?.phase).toEqual({ name: "analysis", sub: "analyzed" });
			expect(await refusedStarts(handle)).toEqual([cvSummaryId]);

			held.release();
			await awaitEnded(cvSummaryId);
			await endRun(handle);
		});

		expect(summaryCalls.filter((name) => name === "askForCvSummary")).toHaveLength(1);
		expect(summaries.saved.map(({ subject }) => subject)).toEqual(["cv"]);
	});

	/**
	 * On a local Temporal server of its own, with a real clock: terminating a run while its summary has an
	 * activity in flight stops the time-skipping server's clock for every later test.
	 */
	it("goes on writing a summary when the run that started it is terminated", async () => {
		const held = holdSummary();
		const { activities, summaries } = stub({
			readCvSummarySources: async () => CV_SUMMARY_SOURCES,
			askForCvSummary: held.ask,
			// No job to tell here: the run rests where analysis leaves it.
			signalPhaseReached: async () => {},
		});
		const applicationId = newApplicationId();
		const local = await TestWorkflowEnvironment.createLocal();
		const worker = await Worker.create({
			connection: local.nativeConnection,
			taskQueue: TASK_QUEUE,
			workflowBundle: { code: bundle },
			activities,
		});

		const ran = await safe(
			worker.runUntil(async () => {
				const handle = await local.client.workflow.signalWithStart(APPLICATION_WORKFLOW, {
					taskQueue: TASK_QUEUE,
					workflowId: runIdOf(applicationId),
					args: [{ applicationId }],
					signal: "applied",
					signalArgs: [{}],
				});
				await held.asked;
				await handle.terminate("development rewinds it");

				held.release();
				const cvSummaryId = summaryWorkflowId({ deployment: "main", applicationId, subject: "cv" });
				await local.client.workflow.getHandle(cvSummaryId).result();
			}),
		);
		await local.teardown();

		ran.unwrap();
		expect(summaries.saved.map(({ subject }) => subject)).toEqual(["cv"]);
	});

	it("logs each summary it cannot start, such as for a run no deployment names, and moves the candidate on", async () => {
		const reports: ApplicationIdlePhase[] = [];
		const { activities, summaryCalls, invited } = stub({
			signalPhaseReached: async (report) => {
				reports.push(report.phase);
				const workflow = env.client.workflow.getHandle(applicationWorkflowId(report.applicationId));
				if (report.phase.name === "analysis")
					await workflow.signal("advance", { from: report.phase });
			},
		});
		const applicationId = newApplicationId();

		await runWorkers(activities, async () => {
			const handle = await startAs(applicationWorkflowId(applicationId), APPLIED, applicationId);
			await invited;
			expect(await awaitSummaries(handle)).toEqual([]);
			await endRun(handle);
		});

		expect(reports.at(0)).toEqual({ name: "analysis", sub: "analyzed" });
		expect(summaryCalls).toEqual([]);
		expect(logged).toContainEqual(
			expect.objectContaining({ level: "ERROR", message: "Could not start a summary" }),
		);
	});

	it("logs a summary that fails, and moves the candidate on without it", async () => {
		const { activities, summaries, reports, invited } = stub({
			readCvSummarySources: async () => {
				throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
			},
		});

		await run(activities, APPLIED, () => invited);

		expect(summaries.saved).toEqual([]);
		expect(reports.at(0)?.phase).toEqual({ name: "analysis", sub: "analyzed" });
		expect(logged).toContainEqual(
			expect.objectContaining({ level: "ERROR", message: "Could not write a summary" }),
		);
	});

	it("has a fresh run rest where the score said, starting no summary again", async () => {
		const { activities, summaryCalls, reports } = stub({
			readCvSummarySources: async () => CV_SUMMARY_SOURCES,
		});

		await runFrom({ ...ANALYZED, flagged: true }, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
			expect(await awaitSummaries(handle)).toEqual([]);
		});

		expect(summaryCalls).toEqual([]);
		expect(reports.at(0)?.phase).toEqual({ name: "analysis", sub: "flagged" });
	});
});

describe("the application workflow's billing", () => {
	it("holds candidate analysis's price before analyzing, and settles it once analysis is saved", async () => {
		const { activities, charges, paid } = stub();

		await run(activities, APPLIED, () => paid);

		const analysis = heldFor(charges, "analysis");
		expect(analysis).toEqual([
			expect.objectContaining({ stage: "analysis", amount: -2_000, status: "pending" }),
		]);
		expect(charges.settled).toEqual(analysis.map(({ id }) => id));
		expect(charges.cancelled).toEqual([]);
	});

	it("fails the run on the first try, reading nothing, when the credit falls short", async () => {
		const { activities, calls, saved } = stub({
			holdCharge: async () => {
				throw ApplicationFailure.nonRetryable("Not enough credit", "InsufficientCredit");
			},
		});

		await run(activities, APPLIED, async (handle) => {
			await expect(handle.result()).rejects.toMatchObject({
				cause: { cause: { type: "InsufficientCredit" } },
			});
		});

		// Every call the run made, as analysisCalls reads only up to a settled charge and none is.
		expect(calls.filter((name) => name === "holdCharge")).toHaveLength(1);
		expect(calls).not.toContain("loadApplication");
		expect(saved).toEqual([]);
	});

	it("rests unread, with nothing read or paid, when the job's reads have filled", async () => {
		const reported: unknown[] = [];
		let told: () => void = () => {};
		const unread = new Promise<void>((resolve) => {
			told = resolve;
		});
		const { activities, saved, charges } = stub({
			holdCharge: async () => null,
			signalPhaseReached: async (report) => {
				reported.push(report.phase);
				told();
			},
		});

		await run(activities, APPLIED, async (handle) => {
			await unread;
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(reported).toEqual([{ name: "analysis", sub: "unread" }]);
		expect(saved).toEqual([]);
		expect(charges.settled).toEqual([]);
	});

	it("cancels the charge, freeing the credit, when analysis fails, and fails as it did", async () => {
		const { activities, charges, saved, paid } = stub({
			loadApplication: async () => {
				throw ApplicationFailure.nonRetryable("No application", "ApplicationNotFound");
			},
		});

		await run(activities, APPLIED, async (handle) => {
			await paid;
			await expect(handle.result()).rejects.toThrow();
		});

		expect(charges.cancelled).toEqual([charges.held.at(0)?.id]);
		expect(charges.settled).toEqual([]);
		expect(saved).toEqual([]);
	});

	it("holds and settles once however many times applied arrives", async () => {
		const { activities, charges, paid } = stub();

		await run(activities, APPLIED, async (handle) => {
			await handle.signal("applied", {});
			await paid;
			expect(await idle(handle)).toBe(true);
		});

		expect(heldFor(charges, "analysis")).toHaveLength(1);
		expect(charges.settled).toHaveLength(1);
	});
});

/** How long an invitation stays open, in ms: seven days. */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** What the stubbed plan costs at Sonnet's list prices, in USD: (9,000 × 2 + 3,000 × 10 + 1,500 × 2.5) / 1,000,000. */
const PLAN_COST_USD = 0.05175;

/** The calls the run made after analysis: the interview's. */
function interviewCalls(calls: readonly string[]): string[] {
	return calls.slice(calls.indexOf("settleCharge") + 1);
}

describe("the screening interview", () => {
	it("stands when its email cannot be sent, the candidate invited all the same", async () => {
		const stubbed = stub({
			sendInterviewInvitation: async () => {
				throw ApplicationFailure.nonRetryable("No name", "CandidateUnreachable");
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(stubbed.interviews.saved).toHaveLength(1);
		expect(stubbed.charges.cancelled).toEqual([]);
	});

	it("emails nobody when no plan could be written", async () => {
		const stubbed = stub({
			askForPlan: async () => {
				throw ApplicationFailure.nonRetryable("Refused", "PlanRefused");
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await idle(handle);
		});

		expect(stubbed.interviews.saved).toEqual([]);
		expect(stubbed.interviews.emailed).toEqual([]);
	});

	it("invites every analyzed candidate for free: has Sonnet plan it, and opens it for a week", async () => {
		const { activities, calls, charges, interviews, usage, invited } = stub();

		await run(activities, APPLIED, async (handle) => {
			await invited;
			expect(await idle(handle)).toBe(true);
		});

		expect(interviewCalls(calls)).toEqual([
			"loadApplication",
			"readPlanSources",
			"storePlanPrompt",
			"askForPlan",
			"recordUsage",
			"storePlan",
			"saveInterview",
			"sendInterviewInvitation",
		]);
		const [held] = heldFor(charges, "screening");
		expect(held).toMatchObject({
			amount: egp.zero.minus(PRICE_BY_STAGE.screening).units,
			status: "pending",
		});
		expect(charges.settled).not.toContain(held?.id);
		expect(charges.cancelled).toEqual([]);
		expect(interviews.emailed).toEqual([held?.applicationId]);

		const [interview] = interviews.saved;
		if (interview === undefined) throw new Error("the candidate should be invited");
		const request = storage.applications.interviews.screening.prompts.plan;
		const prompt = request.prompt(interview.applicationId);
		const key = storage.applications.interviews.screening.plan(interview.applicationId);
		expect(interviews.prompts).toEqual([
			{
				kind: "screening",
				prompt,
				schema: request.schema(interview.applicationId),
				text: PLAN_SOURCES,
			},
		]);
		expect(interviews.plans).toEqual([
			{
				key,
				plan: {
					version: PLAN_VERSION,
					model: "claude-sonnet-5-5",
					prompt,
					createdAt: expect.any(Number),
					sections: callPlan(plan()),
					plan: plan(),
				},
			},
		]);
		const uuid = expect.stringMatching(/^[0-9a-f-]{36}$/);
		expect(interview).toEqual({
			id: uuid,
			applicationId: held?.applicationId,
			kind: "screening",
			plan: key,
			invitedAt: expect.any(Number),
			expiresAt: interview.invitedAt + WEEK_MS,
			sections: expect.any(Array),
		});
		// The call's sections, Sonnet's then ours, each with its questions, named by the workflow's uuid4.
		expect(interview.sections).toEqual(
			callSections(callPlan(plan()), buildCallIds()).map(({ questions, ...section }) => ({
				...section,
				id: uuid,
				questions: questions.map((asked) => ({ ...asked, id: uuid })),
			})),
		);

		expect(usage.filter(({ phase }) => phase === "interview")).toEqual([
			expect.objectContaining({
				task: "interview-plan",
				provider: "anthropic",
				model: "claude-sonnet-5-5",
				mode: "direct",
				inputPrice: 2,
				outputPrice: 10,
				costUsd: expect.closeTo(PLAN_COST_USD, 9),
			}),
		]);
	});

	it("settles the stage once told to look at an interview the agent ended, and records why", async () => {
		const stubbed = stub();
		const { activities, charges, interviews, invited, closed } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			const interviewId = findSaved(stubbed).id;
			await endAsAgent(handle, stubbed, interviewId);
			await closed;
			await handle.signal("interview-changed", { interviewId });
			expect(await idle(handle)).toBe(true);
		});

		expect(interviews.ended).toEqual([
			{ id: findSaved(stubbed).id, reason: "covered", endedAt: expect.any(Number) },
		]);
		const [held] = heldFor(charges, "screening");
		expect(charges.settled).toContain(held?.id);
		expect(charges.settled).toHaveLength(2);
		expect(interviews.dormant).toEqual([]);
	});

	it("ignores being told to look at an interview it did not invite to", async () => {
		const { activities, calls, invited } = stub();

		await run(activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			await handle.signal("interview-changed", { interviewId: crypto.randomUUID() });
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).not.toContain("readInterview");
	});

	it("drops a payload that is not its signal's", async () => {
		const { activities, calls, interviews, invited } = stub();

		await run(activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			const interviewId = interviews.saved.at(0)?.id;
			// The interview's id, but on `applied`'s signal, which carries nothing.
			await handle.signal("applied", { interviewId });
			// No id at all, on its own signal.
			await handle.signal("interview-changed", {});
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).not.toContain("readInterview");
	});

	it("cancels nothing for a candidate who never joined, as they hold no seat", async () => {
		const { activities, charges, interviews, invited, closed } = stub({
			readPendingCharge: async () => null,
		});

		await run(activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			await env.sleep(WEEK_MS);
			await closed;
			expect(await idle(handle)).toBe(true);
		});

		expect(interviews.dormant).toHaveLength(1);
		expect(charges.cancelled).toEqual([]);
	});

	it("marks them dormant a week after the invitation, cancelling the stage's charge", async () => {
		const { activities, charges, interviews, invited, closed } = stub();

		await run(activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			await env.sleep(WEEK_MS);
			await closed;
			expect(await idle(handle)).toBe(true);
		});

		expect(interviews.dormant).toEqual([
			{ id: interviews.saved.at(0)?.id, endedAt: expect.any(Number) },
		]);
		expect(charges.cancelled).toEqual(heldFor(charges, "screening").map(({ id }) => id));
		expect(interviews.ended).toEqual([]);
	});

	it("reminds them on days 2, 4 and 6, of the interview they were invited to", async () => {
		const stubbed = stub();

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);

			await env.sleep(REMINDER_INTERVAL_MS);
			expect(await idle(handle)).toBe(true);
			expect(stubbed.interviews.reminded).toHaveLength(1);

			await env.sleep(2 * REMINDER_INTERVAL_MS);
			expect(await idle(handle)).toBe(true);
			expect(stubbed.interviews.reminded).toHaveLength(3);
		});

		const reminded = stubbed.interviews.reminded;
		expect(reminded).toHaveLength(3);
		expect(reminded.at(0)).toEqual({
			applicationId: heldFor(stubbed.charges, "screening").at(0)?.applicationId,
			kind: "screening",
			type: "start",
		});
		expect(reminded.every(({ type }) => type === "start")).toBe(true);
	});

	it("reminds no one during their call", async () => {
		const stubbed = stub();

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			stubbed.livekit.room = { status: "occupied" };

			await env.sleep(REMINDER_INTERVAL_MS);
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.interviews.reminded).toEqual([]);
	});

	it("goes on, counting it sent, when a reminder cannot be emailed", async () => {
		let attempts = 0;
		const stubbed = stub({
			sendInterviewReminder: async () => {
				attempts += 1;
				throw ApplicationFailure.nonRetryable("No name", "CandidateUnreachable");
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);

			await env.sleep(REMINDER_INTERVAL_MS);
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
			expect(attempts).toBe(1);

			await handle.signal("interview-changed", { interviewId: findSaved(stubbed).id });
			expect(await idle(handle)).toBe(true);
			expect(attempts).toBe(1);
		});
	});

	it("follows up an hour and two days after they left, then starts over once they rejoin", async () => {
		const stubbed = stub();
		const { invited, interviews } = stubbed;

		await run(stubbed.activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			const interviewId = findSaved(stubbed).id;
			changeRow(stubbed, interviewId, { startedAt: 1 });
			await handle.signal("interview-changed", { interviewId });
			expect(await idle(handle)).toBe(true);
			expect(stubbed.rows.get(interviewId)?.leftAt).toEqual(expect.any(Number));
			expect(interviews.reminded).toEqual([]);

			await env.sleep(HOUR_MS);
			expect(await idle(handle)).toBe(true);
			expect(interviews.reminded).toHaveLength(1);

			await env.sleep(REMINDER_INTERVAL_MS - HOUR_MS);
			expect(await idle(handle)).toBe(true);
			expect(interviews.reminded).toHaveLength(2);

			changeRow(stubbed, interviewId, { leftAt: null });
			await handle.signal("interview-changed", { interviewId });
			expect(await idle(handle)).toBe(true);

			await env.sleep(HOUR_MS);
			expect(await idle(handle)).toBe(true);
			expect(interviews.reminded).toHaveLength(3);
		});

		expect(interviews.reminded.every(({ type }) => type === "resume")).toBe(true);
	});

	it("finds an end it was never told of, at its next look", async () => {
		const stubbed = stub();

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			changeRow(stubbed, findSaved(stubbed).id, {
				status: "completed",
				endReason: "out-of-time",
				endedAt: 1,
			});
			await env.sleep(REMINDER_INTERVAL_MS);
			await stubbed.closed;
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.interviews.ended).toMatchObject([{ reason: "out-of-time" }]);
		expect(stubbed.charges.settled).toHaveLength(2);
	});

	it("ends an interview the agent never ended, with every must question finished", async () => {
		const stubbed = stub();

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			const interviewId = findSaved(stubbed).id;
			changeRow(stubbed, interviewId, { startedAt: 1, mustLeft: 0 });
			await handle.signal("interview-changed", { interviewId });
			await stubbed.closed;
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.interviews.ended).toMatchObject([{ reason: "covered" }]);
		expect(stubbed.charges.settled).toHaveLength(2);
	});

	it("reports a started interview to the job, marks them gone, and starts nothing else", async () => {
		const stubbed = stub();

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			const interviewId = findSaved(stubbed).id;
			changeRow(stubbed, interviewId, { startedAt: 1 });
			await handle.signal("interview-changed", { interviewId });
			expect(await idle(handle)).toBe(true);
			expect(stubbed.rows.get(interviewId)?.leftAt).toEqual(expect.any(Number));
		});

		expect(stubbed.reports.map(({ phase }) => phase)).toContainEqual({
			name: "screening",
			sub: "started",
		});
		expect(stubbed.interviews.ended).toEqual([]);
	});

	it(
		"never closes a call going on as the invitation runs out, and ends it once they have left",
		async () => {
			const stubbed = stub();
			const { activities, charges, interviews, invited, livekit } = stubbed;

			await run(activities, APPLIED, async (handle) => {
				await invited;
				await idle(handle);
				const interviewId = findSaved(stubbed).id;
				changeRow(stubbed, interviewId, { startedAt: 1, leftAt: 1 });
				livekit.room = { status: "occupied" };
				await handle.signal("interview-changed", { interviewId });
				await idle(handle);

				await env.sleep(WEEK_MS + LOOK_AGAIN_MS);
				expect(await idle(handle)).toBe(true);
				expect(interviews.ended).toEqual([]);
				expect(interviews.dormant).toEqual([]);

				livekit.room = { status: "empty" };
				await env.sleep(LOOK_AGAIN_MS);
				expect(await idle(handle)).toBe(true);
			});

			expect(stubbed.rows.get(findSaved(stubbed).id)).toMatchObject({
				status: "completed",
				endReason: "candidate-left",
			});
			expect(interviews.ended).toMatchObject([{ reason: "candidate-left" }]);
			expect(charges.cancelled).toEqual([]);
		},
		SLOW_TEST_MS,
	);

	it("keeps an interview whose expiry a join moved as it was closing", async () => {
		const stubbed = stub({ markInterviewDormant: async () => false });

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			await env.sleep(WEEK_MS);
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(stubbed.charges.cancelled).toEqual([]);
		expect(stubbed.interviews.ended).toEqual([]);
	});

	it(
		"waits while LiveKit cannot be read, then acts as if the room were empty",
		async () => {
			const stubbed = stub();

			await run(stubbed.activities, APPLIED, async (handle) => {
				await stubbed.invited;
				await idle(handle);
				const interviewId = findSaved(stubbed).id;
				changeRow(stubbed, interviewId, { startedAt: 1, mustLeft: 0 });
				stubbed.livekit.room = null;
				await handle.signal("interview-changed", { interviewId });
				expect(await idle(handle)).toBe(true);
				expect(stubbed.interviews.ended).toEqual([]);

				await env.sleep(UNKNOWN_LIMIT_MS + LOOK_AGAIN_MS);
				expect(await idle(handle)).toBe(true);
			});

			expect(stubbed.interviews.ended).toMatchObject([{ reason: "covered" }]);
		},
		SLOW_TEST_MS,
	);

	it("never reads the room once D1 says it is over, so an outage cannot hold it up", async () => {
		const stubbed = stub();
		stubbed.livekit.room = null;

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			await endAsAgent(handle, stubbed, findSaved(stubbed).id);
			await stubbed.closed;
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.calls).not.toContain("readInterviewRoom");
		expect(stubbed.interviews.ended).toMatchObject([{ reason: "covered" }]);
	});

	it("survives a look that cannot read D1, and looks again in 5 minutes", async () => {
		let failures = 1;
		const stubbed = stub({
			readInterview: async () => {
				if (failures > 0) {
					failures -= 1;
					throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
				}
				return null;
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			await handle.signal("interview-changed", { interviewId: findSaved(stubbed).id });
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
			expect(stubbed.charges.cancelled).toEqual([]);

			await env.sleep(LOOK_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
		});

		// A row gone leaves nothing to pay for.
		expect(stubbed.charges.cancelled).toEqual(
			heldFor(stubbed.charges, "screening").map(({ id }) => id),
		);
	});

	it("survives a failure recording the end, and tries again in 5 minutes", async () => {
		let failures = 1;
		const stubbed = stub({
			endInterview: async () => {
				if (failures > 0) {
					failures -= 1;
					throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
				}
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await stubbed.invited;
			await idle(handle);
			await endAsAgent(handle, stubbed, findSaved(stubbed).id);
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
			const settledBefore = stubbed.charges.settled.length;

			await env.sleep(LOOK_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
			expect(stubbed.charges.settled).toHaveLength(settledBefore + 1);
		});
	});

	it("asks Sonnet again, told its last plan and the rules it broke, and invites with the second", async () => {
		const asked: Parameters<Activities["askForPlan"]>[0][] = [];
		const { activities, calls, interviews, usage, invited } = stub({
			askForPlan: async (input) => {
				asked.push(input);
				if (asked.length === 1) return { kind: "answered", checked: REJECTED };
				return { kind: "answered", checked: KEPT };
			},
		});

		await run(activities, APPLIED, () => invited);

		expect(asked.map(({ feedback }) => feedback)).toEqual([null, REJECTED]);
		// The sources are read, and the prompt stored, once for both.
		expect(interviewCalls(calls).filter((name) => name === "storePlanPrompt")).toHaveLength(1);
		expect(interviews.plans).toHaveLength(1);
		expect(interviews.saved).toHaveLength(1);
		expect(usage.filter(({ phase }) => phase === "interview")).toHaveLength(2);
	});

	it("does not invite when no plan keeps the rules, and charges nothing", async () => {
		const { activities, calls, charges, interviews, usage, allSaved } = stub({
			askForPlan: async () => ({ kind: "answered", checked: REJECTED }),
		});

		await run(activities, APPLIED, async (handle) => {
			await allSaved;
			expect(await idle(handle)).toBe(true);
		});

		expect(interviewCalls(calls).filter((name) => name === "askForPlan")).toHaveLength(2);
		expect(interviews.plans).toEqual([]);
		expect(interviews.saved).toEqual([]);
		expect(usage.filter(({ phase }) => phase === "interview")).toHaveLength(2);
		expect(charges.cancelled).toEqual(heldFor(charges, "screening").map(({ id }) => id));
	});

	it("does not invite, and goes on, when Claude rejects the request for a plan", async () => {
		let asked = 0;
		const { activities, charges, interviews, usage, allSaved } = stub({
			askForPlan: async () => {
				asked += 1;
				if (asked === 1) return { kind: "answered", checked: REJECTED };
				throw ApplicationFailure.nonRetryable(
					"Claude answered HTTP 400: The compiled grammar is too large",
					"ClaudeRequestRejected",
				);
			},
		});

		await run(activities, APPLIED, async (handle) => {
			await allSaved;
			expect(await idle(handle)).toBe(true);
		});

		expect(asked).toBe(2);
		expect(interviews.saved).toEqual([]);
		// The first answer was paid for; the rejected request cost nothing.
		expect(usage.filter(({ phase }) => phase === "interview")).toHaveLength(1);
		expect(heldFor(charges, "screening")).toEqual([]);
	});

	it("collects a batched plan once its batch has ended, at batch prices", async () => {
		let polls = 0;
		const { activities, usage, invited } = stub({
			askForPlan: async () => ({ kind: "batched", batchId: BATCH_ID }),
			collectPlan: async () => {
				polls += 1;
				// Still running twice, as a batch that ends after a few minutes.
				if (polls <= 2) throw ApplicationFailure.retryable("Batch is in_progress", "BatchPending");
				return KEPT;
			},
		});

		await run(activities, APPLIED, () => skipUntil(invited));

		expect(polls).toBe(3);
		expect(usage.filter(({ phase }) => phase === "interview")).toEqual([
			expect.objectContaining({
				mode: "batch",
				inputPrice: 2,
				costUsd: expect.closeTo(PLAN_COST_USD / 2, 9),
			}),
		]);
	});

	it("asks again when the batch ends without answering, with the same feedback: none", async () => {
		let collected = 0;
		const asked: Parameters<Activities["askForPlan"]>[0][] = [];
		const { activities, interviews, invited } = stub({
			askForPlan: async (input) => {
				asked.push(input);
				return { kind: "batched", batchId: BATCH_ID };
			},
			collectPlan: async () => {
				collected += 1;
				if (collected === 1)
					throw ApplicationFailure.nonRetryable("The request expired", "BatchRequestUnanswered");
				return KEPT;
			},
		});

		await run(activities, APPLIED, () => invited);

		expect(asked.map(({ feedback }) => feedback)).toEqual([null, null]);
		expect(interviews.saved).toHaveLength(1);
	});

	it("does not invite when every batch ends without answering, and records no cost", async () => {
		const { activities, interviews, usage, allSaved } = stub({
			askForPlan: async () => ({ kind: "batched", batchId: BATCH_ID }),
			collectPlan: async () => {
				throw ApplicationFailure.nonRetryable("The request expired", "BatchRequestUnanswered");
			},
		});

		await run(activities, APPLIED, async (handle) => {
			await allSaved;
			expect(await idle(handle)).toBe(true);
		});

		expect(interviews.saved).toEqual([]);
		expect(usage.filter(({ phase }) => phase === "interview")).toEqual([]);
	});
});

/** Runs the workflow as `run` does, on a run that reads this state from D1. */
function runFrom(
	dbState: ApplicationFullState,
	activities: object,
	first: Signalled,
	check: Parameters<typeof run>[2],
) {
	const readApplicationDbState = async (applicationId: ApplicationId) => ({
		...dbState,
		applicationId,
	});
	return run({ ...activities, readApplicationDbState }, first, check);
}

describe("a fresh run", () => {
	it("analyzes, then invites, when D1 says nothing is done, as development's first rewind leaves it", async () => {
		const { activities, calls, saved, interviews, invited } = stub();

		await run(activities, RESUME, async (handle) => {
			await invited;
			expect(await idle(handle)).toBe(true);
		});

		expect(calls.slice(0, 3)).toEqual(["holdCharge", "loadApplication", "readCv"]);
		expect(saved).toHaveLength(SOURCES);
		expect(interviews.saved).toHaveLength(1);
	});

	it("invites at once, for a week, analyzing nothing, when D1 says the candidate is analyzed", async () => {
		const { activities, calls, saved, interviews, invited } = stub();

		await runFrom(ANALYZED, activities, RESUME, async (handle) => {
			await invited;
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).toEqual([
			"loadApplication",
			"readPlanSources",
			"storePlanPrompt",
			"askForPlan",
			"recordUsage",
			"storePlan",
			"saveInterview",
			"sendInterviewInvitation",
		]);
		expect(saved).toEqual([]);
		const [interview] = interviews.saved;
		expect(interview?.expiresAt).toBe((interview?.invitedAt ?? 0) + WEEK_MS);
	});

	it("fails, doing nothing, for an application that does not exist", async () => {
		const { activities, calls } = stub({
			readApplicationDbState: async () => {
				throw ApplicationFailure.nonRetryable("No application", "ApplicationNotFound");
			},
		});

		await run(activities, RESUME, async (handle) => {
			await idle(handle);
			expect((await handle.describe()).status.name).toBe("FAILED");
		});

		expect(calls).toEqual([]);
	});
});

describe("a run handed a state at continue-as-new", () => {
	/** Starts a run handed this state by the run before it, as a new build's first would be. */
	function startHanded(state: unknown) {
		const applicationId = newApplicationId();
		return env.client.workflow.start(APPLICATION_WORKFLOW, {
			taskQueue: TASK_QUEUE,
			workflowId: runIdOf(applicationId),
			args: [{ applicationId, state }],
		});
	}

	/** Runs a worker with these activities until `check` is done, then ends the run. */
	async function runHanded(state: unknown, activities: object, check: () => Promise<void>) {
		await runWorkers(activities, async () => {
			const handle = await startHanded(state);
			expect(await idle(handle)).toBe(true);
			await check();
			await endRun(handle);
		});
	}

	it("takes this build's shape as it is, reading nothing from D1", async () => {
		let reads = 0;
		const { activities, calls } = stub({
			readApplicationDbState: async () => {
				reads += 1;
				return NOTHING_DONE;
			},
		});
		const stage = { name: "assessment", assessment: { status: "evaluated" } };
		const handed = {
			applicationId: crypto.randomUUID(),
			jobId: JOB,
			stage,
			lastReportedPhase: { name: "assessment", sub: "evaluated" },
		};

		await runHanded(handed, activities, async () => {
			expect(reads).toBe(0);
			expect(calls).toEqual([]);
		});
	});

	it("carries on evaluating a screening interview handed on mid-evaluation, reading nothing from D1", async () => {
		let reads = 0;
		const stubbed = stub({
			readApplicationDbState: async () => {
				reads += 1;
				return NOTHING_DONE;
			},
		});
		const interview = {
			status: "evaluating",
			id: INTERVIEW_ID,
			since: 1,
			reason: "covered",
		};
		const handed = {
			applicationId: crypto.randomUUID(),
			jobId: JOB,
			stage: { name: "screening", interview },
			lastReportedPhase: null,
		};

		await runHanded(handed, stubbed.activities, async () => {
			expect(reads).toBe(0);
			expect(stubbed.interviews.evaluations).toHaveLength(1);
			expect(stubbed.charges.settled).toEqual([CHARGE_ID]);
		});
	});

	it("rebuilds from D1 when handed a screening interview still settling, as the last build hands one on", async () => {
		let reads = 0;
		const stubbed = stub({
			readApplicationDbState: async (applicationId) => {
				reads += 1;
				return { ...buildEndedPending("covered"), applicationId };
			},
		});
		const interview = {
			status: "settling",
			id: INTERVIEW_ID,
			chargeId: CHARGE_ID,
			reason: "covered",
		};
		const handed = {
			applicationId: crypto.randomUUID(),
			jobId: JOB,
			stage: { name: "screening", interview },
			lastReportedPhase: null,
		};

		await runHanded(handed, stubbed.activities, async () => {
			expect(reads).toBe(1);
			expect(stubbed.interviews.evaluations).toHaveLength(1);
			expect(stubbed.charges.settled).toEqual([CHARGE_ID]);
		});
	});

	it("evaluates a technical interview an older build handed on settling, rebuilt from D1", async () => {
		let reads = 0;
		const stubbed = stub({
			readApplicationDbState: async (applicationId) => {
				reads += 1;
				return {
					...EVALUATED,
					applicationId,
					charges: [...EVALUATED.charges, { id: CHARGE_ID, stage: "technical", status: "pending" }],
					technical: { status: "completed", id: INTERVIEW_ID, endReason: "covered", video: null },
				};
			},
		});
		const interview = {
			status: "settling",
			id: INTERVIEW_ID,
			chargeId: CHARGE_ID,
			reason: "covered",
		};
		const handed = {
			applicationId: crypto.randomUUID(),
			jobId: JOB,
			stage: { name: "technical", interview },
			lastReportedPhase: null,
		};

		await runHanded(handed, stubbed.activities, async () => {
			expect(reads).toBe(1);
			expect(stubbed.interviews.evaluations).toHaveLength(1);
			expect(stubbed.charges.settled).toEqual([CHARGE_ID]);
		});
	});

	it("rebuilds from D1 when an older build handed on another shape", async () => {
		let reads = 0;
		const { activities, calls } = stub({
			readApplicationDbState: async () => {
				reads += 1;
				return EVALUATED;
			},
		});
		const older = {
			applied: true,
			screened: true,
			interview: { status: "completed" },
			assessment: { status: "evaluated" },
		};

		await runHanded(older, activities, async () => {
			expect(reads).toBe(1);
			expect(calls).toEqual([]);
		});
	});
});

describe("reporting where the application came to rest to the job", () => {
	it("tells the job the candidate waits, then was invited, with nothing of the work on the way", async () => {
		const { activities, reports, interviews, invited } = stub();

		await run(activities, APPLIED, async (handle) => {
			await invited;
			expect(await idle(handle)).toBe(true);
		});

		expect(reports.map(({ phase }) => phase)).toEqual([
			{ name: "analysis", sub: "analyzed" },
			{ name: "screening", sub: "invited" },
		]);
		expect(reports.at(0)).toMatchObject({ jobId: JOB, applicationId: expect.any(String) });
		expect(interviews.saved).toHaveLength(1);
	});

	it("scores the reports it read, with no flag for a GitHub and a LinkedIn with work on them", async () => {
		const scores: StageScore[] = [];
		const { activities } = stub({
			saveScore: async (score) => {
				scores.push(score);
			},
		});

		await run(activities, APPLIED, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(scores).toEqual([
			expect.objectContaining({
				stage: "analysis",
				version: SCORE_VERSION,
				score: expect.any(Number),
				flags: [],
			}),
		]);
	});

	it("rests a candidate with an empty GitHub at its own phase, and an advance does not move them", async () => {
		const scores: StageScore[] = [];
		const { activities, reports, charges, interviews } = stub({
			pickGithubRepositories: async ({ files }) =>
				judged({ "pick-1": { skip: 1 } }, files.prompt, TOKENS.pick),
			saveScore: async (score) => {
				scores.push(score);
			},
		});

		await run(activities, APPLIED, async (handle) => {
			expect(await idle(handle)).toBe(true);
			await handle.signal("advance", { from: { name: "analysis", sub: "flagged" } });
			await handle.signal("advance", FROM_ANALYZED);
			expect(await idle(handle)).toBe(true);
		});

		expect(scores).toEqual([expect.objectContaining({ score: 0, flags: ["empty-github"] })]);
		expect(reports.map(({ phase }) => phase)).toEqual([{ name: "analysis", sub: "flagged" }]);
		expect(charges.held.map(({ stage }) => stage)).toEqual(["analysis"]);
		expect(interviews.saved).toEqual([]);
	});

	it("fails before anything is read or spent for a job with no level", async () => {
		const { activities, calls, charges } = stub({
			loadApplication: async (applicationId) =>
				applicant(applicationId, { brief: { ...brief, seniority: null } }),
		});

		await run(activities, APPLIED, async (handle) => {
			await expect(handle.result()).rejects.toThrow();
		});

		expect(calls).not.toContain("readCv");
		expect(charges.cancelled).toEqual([charges.held.at(0)?.id]);
	});

	it("holds an analyzed candidate until the job advances them, charging nothing before", async () => {
		const { activities, reports, charges, interviews, invited } = stub({
			signalPhaseReached: async (report) => {
				if (report.phase.name === "analysis") waiting.push(report);
			},
		});
		const waiting: unknown[] = [];

		await run(activities, APPLIED, async (handle) => {
			expect(await idle(handle)).toBe(true);
			expect(waiting).toHaveLength(1);
			expect(charges.held.map(({ stage }) => stage)).toEqual(["analysis"]);
			expect(interviews.saved).toEqual([]);

			await handle.signal("advance", FROM_ANALYZED);
			await invited;
			expect(interviews.saved).toHaveLength(1);
		});

		expect(reports).toEqual([]);
	});

	it("tells the job each phase it rests in, in order", async () => {
		const { activities, reports } = stub();

		await runFrom(EVALUATED, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
			await handle.signal("advance", FROM_EVALUATED);
			expect(await idle(handle)).toBe(true);
		});

		expect(reports.map(({ phase }) => phase)).toEqual([
			{ name: "assessment", sub: "evaluated" },
			{ name: "technical", sub: "invited" },
		]);
	});

	it("builds the video once the charge is settled, and only then tells the job", async () => {
		const { activities, calls, interviews, reports } = stub();
		const dbState: ApplicationFullState = {
			...ANALYZED,
			charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "settled" }],
			screening: { status: "completed", id: INTERVIEW_ID, endReason: "covered", video: null },
		};

		await runFrom(dbState, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).toEqual(VIDEO_CALLS);
		expect(interviews.videos).toEqual([
			{
				id: INTERVIEW_ID,
				video: expect.stringMatching(/interviews\/screening\/calls\/final\.mp4$/),
			},
		]);
		expect(reports.map(({ phase }) => phase)).toEqual([{ name: "screening", sub: "completed" }]);
	});

	it("builds the video from what is there when a recording never ends", async () => {
		const { activities, calls } = stub({
			awaitRecordings: async () => {
				throw ApplicationFailure.nonRetryable("A recording runs", "RecordingsPending");
			},
		});
		const dbState: ApplicationFullState = {
			...ANALYZED,
			charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "settled" }],
			screening: { status: "completed", id: INTERVIEW_ID, endReason: "covered", video: null },
		};

		await runFrom(dbState, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).toEqual(VIDEO_CALLS);
	});

	it("tells the job again when a running run is signalled, as a restarted job asks", async () => {
		const { activities, reports } = stub();

		await runFrom(INTERVIEWED, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
			await handle.signal("applied", {});
			expect(await idle(handle)).toBe(true);
		});

		expect(reports.map(({ phase }) => phase)).toEqual([
			{ name: "screening", sub: "evaluated" },
			{ name: "screening", sub: "evaluated" },
		]);
	});

	it("builds nothing for a call with no segments, and moves on", async () => {
		const { activities, calls, reports } = stub({ planVideo: async () => 0 });
		const dbState: ApplicationFullState = {
			...ANALYZED,
			charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "settled" }],
			screening: { status: "completed", id: INTERVIEW_ID, endReason: "covered", video: null },
		};

		await runFrom(dbState, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).toEqual(["awaitRecordings", "planVideo"]);
		expect(reports.map(({ phase }) => phase)).toEqual([{ name: "screening", sub: "completed" }]);
	});

	it("moves on with no video when it cannot be built", async () => {
		const { activities, calls, interviews, reports } = stub({
			composeVideo: async () => {
				throw ApplicationFailure.nonRetryable("No audio", "VideoFileMissing");
			},
		});
		const dbState: ApplicationFullState = {
			...ANALYZED,
			charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "settled" }],
			screening: { status: "completed", id: INTERVIEW_ID, endReason: "covered", video: null },
		};

		await runFrom(dbState, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).not.toContain("saveVideo");
		expect(interviews.videos).toEqual([]);
		expect(reports.map(({ phase }) => phase)).toEqual([{ name: "screening", sub: "completed" }]);
	});

	it("tells the job again after a restart, as it may never have heard", async () => {
		const { activities, reports, calls } = stub();

		await runFrom(INTERVIEWED, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(reports.map(({ phase }) => phase)).toEqual([{ name: "screening", sub: "evaluated" }]);
		expect(calls).toEqual([]);
	});
});

describe("a run terminated, then started again", () => {
	it("picks up invited, analyzing and planning nothing again, though `applied` is sent twice", async () => {
		let dbState = NOTHING_DONE;
		const stubbed = stub({
			readApplicationDbState: async (applicationId) => ({ ...dbState, applicationId }),
		});
		const { activities, calls, charges, interviews, invited, closed } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			const [saved] = interviews.saved;
			if (saved === undefined) throw new Error("the interview should be saved");
			const [charge] = heldFor(charges, "screening");
			if (charge === undefined) throw new Error("the interview should be charged");
			dbState = {
				...ANALYZED,
				charges: [...ANALYZED.charges, { id: charge.id, stage: charge.stage, status: "pending" }],
				screening: {
					status: "invited",
					id: saved.id,
					invitedAt: saved.invitedAt,
					startedAt: null,
					leftAt: null,
				},
			};
			await awaitSummaries(handle);
			await handle.terminate("the test restarts it");
			const before = calls.length;

			await start(APPLIED, applicationOf(handle));
			expect(await idle(handle)).toBe(true);
			// Nothing of the invitation again: only the look a fresh run takes.
			expect(calls.slice(before)).toEqual(["readInterview", "readInterviewRoom"]);

			await endAsAgent(handle, stubbed, saved.id);
			await closed;
			expect(await idle(handle)).toBe(true);
			expect(charges.settled).toContain(charge.id);
		});
	});

	it("evaluates an interview the agent ended before the run heard, and settles its charge", async () => {
		const { activities, calls, charges, interviews } = stub();

		await runFrom(buildEndedPending("out-of-time"), activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(sortSideBySide(calls)).toEqual([...EVALUATION_CALLS, ...VIDEO_CALLS]);
		expect(interviews.ended).toMatchObject([{ id: INTERVIEW_ID, reason: "out-of-time" }]);
		expect(charges.settled).toEqual([CHARGE_ID]);
	});

	it("marks dormant an invitation that ran out while no run was open", async () => {
		const stubbed = stub();
		stubbed.rows.set(INTERVIEW_ID, { ...buildRowInvited(0), expiresAt: 1 });
		const dbState: ApplicationFullState = {
			...ANALYZED,
			charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "pending" }],
			screening: {
				status: "invited",
				id: INTERVIEW_ID,
				invitedAt: 0,
				startedAt: null,
				leftAt: null,
			},
		};

		await runFrom(dbState, stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.calls).toEqual([
			"readInterview",
			"readInterviewRoom",
			"markInterviewDormant",
			"cancelCharge",
		]);
		expect(stubbed.charges.cancelled).toEqual([CHARGE_ID]);
	});

	it("settles, never cancels, an interview D1 says ended since the run's read", async () => {
		const stubbed = stub();
		stubbed.rows.set(INTERVIEW_ID, {
			...buildRowInvited(0),
			status: "completed",
			endReason: "covered",
			endedAt: 1,
		});
		const dbState: ApplicationFullState = {
			...ANALYZED,
			charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status: "pending" }],
			// The run read this before the agent ended it: invited, and the signal never came.
			screening: {
				status: "invited",
				id: INTERVIEW_ID,
				invitedAt: 0,
				startedAt: null,
				leftAt: null,
			},
		};

		await runFrom(dbState, stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.calls.at(0)).toBe("readInterview");
		expect(sortSideBySide(stubbed.calls.slice(1))).toEqual([...EVALUATION_CALLS, ...VIDEO_CALLS]);
		expect(stubbed.interviews.ended).toMatchObject([{ id: INTERVIEW_ID, reason: "covered" }]);
		expect(stubbed.charges.settled).toEqual([CHARGE_ID]);
		expect(stubbed.charges.cancelled).toEqual([]);
	});

	it("keeps the reminders on the clock: 3 days in, the next goes on day 4, and no invitation again", async () => {
		const { activities, assessment } = stub();
		const now = await env.currentTimeMs();
		const dbState: ApplicationFullState = {
			...INTERVIEWED,
			submission: makeSubmissionAssigned(now - REMINDER_INTERVAL_MS - REMINDER_INTERVAL_MS / 2),
		};

		await runFrom(dbState, activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
			expect(assessment.emails).toEqual([]);
			await env.sleep(REMINDER_INTERVAL_MS / 2);
			expect(await idle(handle)).toBe(true);
		});

		expect(assessment.emails).toEqual(reminders("start", 1));
	});

	it("assigns the assessment when a fresh run is advanced from the finished call, as development's rewind does", async () => {
		const { activities, assessment, saved, interviews } = stub();

		await runFrom(INTERVIEWED, activities, ["advance", FROM_SCREENED], async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(saved).toEqual([]);
		expect(interviews.saved).toEqual([]);
		expect(assessment.assigned).toHaveLength(1);
		expect(assessment.emails).toEqual([{ template: "assessment-invitation" }]);
	});
});

/** The reminder emails of one type, as many as the run sent. */
function reminders(type: ReminderType, count: number): AssessmentEmail[] {
	return Array.from({ length: count }, () => ({ template: "assessment-reminder", type }));
}

/** How many steps come before the score and the usage, which run side by side. */
const STEPS_BEFORE_SIDE_BY_SIDE = 5;

/** How many steps run side by side: the score and the usage. */
const SIDE_BY_SIDE_STEPS = 2;

/**
 * Every step of evaluating an ended call Clef answers about, in order, the side-by-side pair sorted, as
 * `sortSideBySide` leaves them. The charge comes last, so a charge settled always has a report behind it.
 */
const EVALUATION_CALLS = [
	"endInterview",
	"readScreeningEvidence",
	"judgeScreening",
	"saveInterviewEvaluation",
	"loadApplication",
	"recordUsage",
	"saveScore",
	"settleCharge",
];

/**
 * The calls of an evaluation with the steps that run side by side sorted, as either may start first:
 * [end, read, judge, save, load, saveScore, recordUsage, settle] → […, load, recordUsage, saveScore, settle].
 */
function sortSideBySide(calls: readonly string[]): string[] {
	const after = STEPS_BEFORE_SIDE_BY_SIDE + SIDE_BY_SIDE_STEPS;
	return [
		...calls.slice(0, STEPS_BEFORE_SIDE_BY_SIDE),
		...calls.slice(STEPS_BEFORE_SIDE_BY_SIDE, after).toSorted(),
		...calls.slice(after),
	];
}

/** Takes the run through the screening interview: invited, then ended by the agent. */
async function interview(
	handle: Awaited<ReturnType<typeof start>>,
	stubbed: ReturnType<typeof stub>,
) {
	await stubbed.invited;
	await idle(handle);
	await endAsAgent(handle, stubbed, findSaved(stubbed).id);
	await stubbed.closed;
	await idle(handle);
}

/** Takes the run past the interview to an accepted submission, and lets it act on it. */
async function submit(handle: Awaited<ReturnType<typeof start>>, stubbed: ReturnType<typeof stub>) {
	await interview(handle, stubbed);
	await handle.signal("advance", FROM_SCREENED);
	await idle(handle);
	await handle.signal("assessment-submitted", {});
	await idle(handle);
}

/** Moves the test server's clock on by one reminder's interval, and lets the run act on it. */
async function nextReminder(handle: Awaited<ReturnType<typeof start>>) {
	await env.sleep(REMINDER_INTERVAL_MS);
	await idle(handle);
}

describe("the assessment", () => {
	it("invites once the interview is over, holding nothing, then reminds to start every 2 days until dormant", async () => {
		const stubbed = stub();
		const { activities, assessment, charges } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await interview(handle, stubbed);
			await handle.signal("advance", FROM_SCREENED);
			await idle(handle);
			expect(assessment.emails).toEqual([{ template: "assessment-invitation" }]);
			for (let sent = 1; sent <= MAX_REMINDERS; sent++) {
				await nextReminder(handle);
				expect(assessment.emails).toEqual([
					{ template: "assessment-invitation" },
					...reminders("start", sent),
				]);
			}
			await nextReminder(handle);
			expect(assessment.dormant).toHaveLength(1);
			await nextReminder(handle);
		});

		expect(assessment.assigned).toHaveLength(1);
		expect(assessment.emails).toHaveLength(MAX_REMINDERS + 1);
		expect(heldFor(charges, "assessment")).toEqual([]);
	});

	it("reminds to submit from the opening, then emails the receipt, holds the stage and archives the repository once submitted", async () => {
		const stubbed = stub();
		const { activities, assessment, calls, charges } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await interview(handle, stubbed);
			await handle.signal("advance", FROM_SCREENED);
			await idle(handle);
			// Opened halfway to the first reminder to start: the reminders to submit count from then.
			await env.sleep(REMINDER_INTERVAL_MS / 2);
			const assignedAt = assessment.assigned.at(0)?.assignedAt;
			if (assignedAt === undefined) throw new Error("the assessment should be assigned");
			const openedAt = assignedAt + REMINDER_INTERVAL_MS / 2;
			await handle.signal("assessment-opened", { openedAt });
			await idle(handle);
			await env.sleep(REMINDER_INTERVAL_MS / 2);
			await idle(handle);
			expect(assessment.emails).toEqual([{ template: "assessment-invitation" }]);
			await env.sleep(REMINDER_INTERVAL_MS / 2);
			await idle(handle);
			expect(assessment.emails).toEqual([
				{ template: "assessment-invitation" },
				...reminders("submit", 1),
			]);
			await handle.signal("assessment-submitted", {});
			await handle.signal("assessment-submitted", {});
			expect(await idle(handle)).toBe(true);
			await nextReminder(handle);
		});

		// The receipt goes first, then the archive, its HEAD packed once the bundle is kept, and the
		// charge is held only once the job releases it.
		const receipt = calls.lastIndexOf("sendAssessmentEmail");
		const archiving = calls.slice(receipt + 1, receipt + 3);
		expect(archiving.toSorted()).toEqual(["archiveIssuesAndPulls", "archiveRepository"]);
		expect(calls.indexOf("archiveRepository")).toBeLessThan(calls.indexOf("archiveHead"));
		expect(calls.filter((name) => name === "archiveHead")).toHaveLength(1);
		expect(calls.lastIndexOf("archiveHead")).toBeLessThan(calls.lastIndexOf("holdCharge"));

		expect(assessment.emails).toEqual([
			{ template: "assessment-invitation" },
			...reminders("submit", 1),
			{ template: "assessment-submission" },
		]);
		expect(assessment.dormant).toEqual([]);
		expect(heldFor(charges, "assessment")).toEqual([
			expect.objectContaining({
				amount: egp.zero.minus(PRICE_BY_STAGE.assessment).units,
				status: "pending",
			}),
		]);
	});

	it("goes on to hold the stage when the archive holds no repository to pack the HEAD of", async () => {
		const stubbed = stub({ archiveHead: async () => false });
		const { activities, calls, charges } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await submit(handle, stubbed);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(calls.filter((name) => name === "archiveHead")).toHaveLength(1);
		expect(heldFor(charges, "assessment")).toHaveLength(1);
	});

	it("goes on when an email cannot be sent, reminding all the same", async () => {
		const stubbed = stub({
			sendAssessmentEmail: async () => {
				throw ApplicationFailure.nonRetryable("No name", "CandidateUnreachable");
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await interview(handle, stubbed);
			await handle.signal("advance", FROM_SCREENED);
			await idle(handle);
			for (let sent = 0; sent <= MAX_REMINDERS; sent++) await nextReminder(handle);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(stubbed.calls.filter((name) => name === "sendAssessmentEmail")).toHaveLength(
			MAX_REMINDERS + 1,
		);
		expect(stubbed.assessment.dormant).toHaveLength(1);
	});

	it("evaluates the archived submission, saves its report and what it cost, then settles the charge", async () => {
		const stubbed = stub();
		const { activities, assessment, calls, charges, usage } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await submit(handle, stubbed);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(calls.filter((name) => name === "judgeSubmission")).toHaveLength(1);
		const prompt = promptAt("assessment/prompts/evaluation");
		expect(assessment.evaluations).toEqual([
			{
				applicationId: expect.any(String),
				version: ASSESSMENT_VERSION,
				report: {
					skipped: null,
					rubric: submission().rubric,
					summary: {
						tree: submission().summary,
						files: { read: 2, unread: 0 },
						commits: {
							total: 2,
							conventional: { level: "too-few", commits: 2, conventional: 2 },
						},
						pullRequests: { total: 1, merged: 1 },
						issues: { total: 1, closed: 0 },
					},
					answers: assessmentAnswers,
					prompt,
				},
				createdAt: expect.any(Number),
			},
		]);
		expect(usage.filter(({ phase }) => phase === "assessment")).toEqual([
			expect.objectContaining({ task: "assessment", inputTokens: TOKENS.assessment, prompt }),
		]);
		expect(charges.settled).toContain(heldFor(charges, "assessment").at(0)?.id);
	});

	it("starts the submission's summary once it is evaluated, and tells the job without waiting for it", async () => {
		const held = holdSummary();
		/** How many evaluations were saved when the summary read its sources. */
		const evaluatedBefore: number[] = [];
		const stubbed = stub({
			readAssessmentSummarySources: async () => {
				evaluatedBefore.push(stubbed.assessment.evaluations.length);
				return ASSESSMENT_SUMMARY_SOURCES;
			},
			askForAssessmentSummary: held.ask,
		});
		const { activities, summaries, usage, reports } = stubbed;
		const assessmentSummaryFiles = storage.applications.assessment.prompts.summary;

		await run(activities, APPLIED, async (handle) => {
			await submit(handle, stubbed);
			await held.asked;
			await idle(handle);
			const applicationId = applicationOf(handle);

			// The job heard it evaluated, with its summary still unanswered.
			expect(reports.at(-1)?.phase).toEqual({ name: "assessment", sub: "evaluated" });
			expect(summaries.saved).toEqual([]);

			held.release();
			expect(await awaitSummaries(handle)).toContainEqual(
				summaryWorkflowId({ deployment: "main", applicationId, subject: "assessment" }),
			);
			expect(summaries.prompts).toContainEqual({
				promptKey: assessmentSummaryFiles.prompt(applicationId),
				message: renderAssessmentSummaryMessage(brief, ASSESSMENT_SUMMARY_SOURCES),
			});
			expect(summaries.saved).toEqual([
				expect.objectContaining({
					subject: "assessment",
					answerKey: assessmentSummaryFiles.answer(applicationId),
				}),
			]);
		});

		expect(evaluatedBefore).toEqual([1]);
		expect(usage).toContainEqual(
			expect.objectContaining({ phase: "assessment", task: "assessment-summary" }),
		);
	});

	it("scores the submission it evaluated, from Clef's answers", async () => {
		const scores: StageScore[] = [];
		const stubbed = stub({
			saveScore: async (score) => {
				scores.push(score);
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await submit(handle, stubbed);
		});

		expect(scores.filter(({ stage }) => stage === "assessment")).toEqual([
			expect.objectContaining({
				version: ASSESSMENT_SCORE_VERSION,
				score: expect.any(Number),
				flags: [],
			}),
		]);
	});

	it("reports a submission it could not archive unreadable, asking nothing, and cancels the charge", async () => {
		const scores: StageScore[] = [];
		const stubbed = stub({
			archiveRepository: async () => {
				throw ApplicationFailure.nonRetryable("Repository not found", "RepositoryUnreadable");
			},
			readSubmission: async () => null,
			saveScore: async (score) => {
				scores.push(score);
			},
		});
		const { activities, assessment, calls, charges, usage } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await submit(handle, stubbed);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(calls).not.toContain("judgeSubmission");
		// No bundle kept, so no HEAD to pack out of it.
		expect(calls).not.toContain("archiveHead");
		expect(assessment.evaluations.map(({ report }) => report)).toEqual([
			{ skipped: "unreadable", rubric: [], summary: null, answers: {}, prompt: null },
		]);
		expect(usage.filter(({ phase }) => phase === "assessment")).toEqual([]);
		expect(charges.cancelled).toContain(heldFor(charges, "assessment").at(0)?.id);
		expect(scores.filter(({ stage }) => stage === "assessment")).toEqual([]);
	});

	it("cancels the charge and fails when Clef cannot evaluate the submission", async () => {
		const stubbed = stub({
			judgeSubmission: async () => {
				throw ApplicationFailure.nonRetryable("Too many tokens", "ClefRefused");
			},
		});
		const { activities, assessment, charges } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await submit(handle, stubbed);
			expect((await handle.describe()).status.name).toBe("FAILED");
		});

		expect(assessment.evaluations).toEqual([]);
		expect(charges.cancelled).toContain(heldFor(charges, "assessment").at(0)?.id);
	});

	it("ignores the assessment while the screening interview is open", async () => {
		const { activities, calls, invited } = stub();

		await run(activities, APPLIED, async (handle) => {
			await invited;
			await idle(handle);
			await handle.signal("advance", FROM_SCREENED);
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).not.toContain("assignAssessment");
	});
});

/** Runs the workflow with the assessment evaluated in D1, and the candidate moved on from it. */
function runMovedToTechnical(activities: object, check: Parameters<typeof run>[2]) {
	return runFrom(EVALUATED, activities, ["advance", FROM_EVALUATED], check);
}

/** The interview saved for the technical stage; every other one is the screening's. */
function findSavedTechnical({ interviews }: ReturnType<typeof stub>): NewInterview {
	const saved = interviews.saved.find(({ kind }) => kind === "technical");
	if (saved === undefined) throw new Error("the technical interview should be saved");
	return saved;
}

/** The charge held for the technical stage. */
function findTechnicalCharge({ charges }: ReturnType<typeof stub>): Transaction {
	const [charge] = heldFor(charges, "technical");
	if (charge === undefined) throw new Error("the technical interview should be charged");
	return charge;
}

describe("the technical interview", () => {
	it("packs HEAD, writes the plan, saves the interview for a week, then emails, all for free", async () => {
		const stubbed = stub();
		const { activities, calls, charges, interviews, technical, usage } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).toEqual([
			"archiveHead",
			"loadApplication",
			"readTechnicalPlanSources",
			"storePlanPrompt",
			"askForTechnicalPlan",
			"recordUsage",
			"storePlan",
			"saveInterview",
			"sendInterviewInvitation",
		]);
		const interview = findSavedTechnical(stubbed);
		expect(interview.expiresAt).toBe(interview.invitedAt + WEEK_MS);
		expect(interview.plan).toBe(interviews.plans.at(0)?.key);
		expect(interview.sections.map(({ name }) => name)).toEqual([
			"assessment-walkthrough",
			"code-reading",
			"decisions",
			"weak-spots",
			"change",
			"ownership",
		]);
		expect(interviews.prompts.at(0)).toMatchObject({ kind: "technical", text: PLAN_SOURCES });
		expect(interviews.plans.at(0)?.plan.plan).toEqual(buildPlan());
		expect(technical.emailed).toHaveLength(1);
		expect(usage.map(({ task }) => task)).toEqual(["interview-plan"]);
		expect(findTechnicalCharge(stubbed).status).toBe("pending");
		expect(charges.settled).toEqual([]);
		expect(charges.cancelled).toEqual([]);
	});

	it("moves on only once the assessment is evaluated, and once", async () => {
		const stubbed = stub();
		const { activities, calls } = stubbed;

		await run(activities, APPLIED, async (handle) => {
			await interview(handle, stubbed);
			await handle.signal("advance", FROM_EVALUATED);
			expect(await idle(handle)).toBe(true);
			expect(calls).not.toContain("archiveHead");
			await handle.signal("advance", FROM_SCREENED);
			await idle(handle);
			await handle.signal("assessment-submitted", {});
			await idle(handle);
			await handle.signal("advance", FROM_EVALUATED);
			await handle.signal("advance", FROM_EVALUATED);
			expect(await idle(handle)).toBe(true);
		});

		// Packed once with the submission's archive, then once as the technical interview is prepared.
		expect(calls.filter((name) => name === "archiveHead")).toHaveLength(2);
		expect(findSavedTechnical(stubbed).kind).toBe("technical");
	});

	it("asks again with what the plan broke, and keeps the second", async () => {
		const asked: Parameters<Activities["askForTechnicalPlan"]>[0][] = [];
		const stubbed = stub({
			askForTechnicalPlan: async (args) => {
				asked.push(args);
				const checked = asked.length === 1 ? TECHNICAL_REJECTED : TECHNICAL_KEPT;
				return { kind: "answered", checked };
			},
		});

		await runMovedToTechnical(stubbed.activities, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(asked.map(({ feedback }) => feedback)).toEqual([null, TECHNICAL_REJECTED]);
		expect(asked.at(0)?.files).toEqual(FILES);
		expect(findSavedTechnical(stubbed).kind).toBe("technical");
	});

	it("collects a batched answer, against the files Sonnet read", async () => {
		const collected: Parameters<Activities["collectTechnicalPlan"]>[0][] = [];
		const stubbed = stub({
			askForTechnicalPlan: async () => ({ kind: "batched", batchId: BATCH_ID }),
			collectTechnicalPlan: async (args) => {
				collected.push(args);
				return TECHNICAL_KEPT;
			},
		});

		await runMovedToTechnical(stubbed.activities, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(collected).toEqual([{ batchId: BATCH_ID, files: FILES }]);
		expect(findSavedTechnical(stubbed).kind).toBe("technical");
	});

	it("gives up on a plan that keeps breaking a rule: not invited, nothing charged", async () => {
		const stubbed = stub({
			askForTechnicalPlan: async () => ({ kind: "answered", checked: TECHNICAL_REJECTED }),
		});
		const { activities, calls, charges, interviews, technical } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(calls.filter((name) => name === "askForTechnicalPlan")).toHaveLength(2);
		expect(interviews.saved).toEqual([]);
		expect(interviews.plans).toEqual([]);
		expect(technical.emailed).toEqual([]);
		expect(heldFor(charges, "technical")).toEqual([]);
	});

	it("invites to nothing when the archive holds no repository, asking Sonnet nothing", async () => {
		const stubbed = stub({ archiveHead: async () => false });
		const { activities, calls, charges, interviews } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).not.toContain("askForTechnicalPlan");
		expect(interviews.saved).toEqual([]);
		expect(heldFor(charges, "technical")).toEqual([]);
	});

	it("invites to nothing when the sources hold no repository after all", async () => {
		const stubbed = stub({ readTechnicalPlanSources: async () => null });
		const { activities, calls, charges, interviews } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(calls).not.toContain("askForTechnicalPlan");
		expect(interviews.saved).toEqual([]);
		expect(heldFor(charges, "technical")).toEqual([]);
	});

	it("fails as it failed, nothing charged, when the plan's steps fail for good", async () => {
		const stubbed = stub({
			readTechnicalPlanSources: async () => {
				throw ApplicationFailure.nonRetryable("No assessment", "AssessmentNotAssigned");
			},
		});
		const { activities, charges } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			await idle(handle);
			expect((await handle.describe()).status.name).toBe("FAILED");
		});

		expect(heldFor(charges, "technical")).toEqual([]);
	});

	it("stands when its email cannot be sent, the candidate invited all the same", async () => {
		const stubbed = stub({
			sendInterviewInvitation: async () => {
				throw ApplicationFailure.nonRetryable("No name", "CandidateUnreachable");
			},
		});
		const { activities, charges } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
		});

		expect(findSavedTechnical(stubbed).kind).toBe("technical");
		expect(charges.cancelled).toEqual([]);
	});

	it("evaluates both halves once the agent ends it, saves the report, score and cost, then settles", async () => {
		const stubbed = stub();
		const { activities, charges, interviews, scores, usage } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			await idle(handle);
			await endAsAgent(handle, stubbed, findSavedTechnical(stubbed).id);
			expect(await idle(handle)).toBe(true);
		});

		const saved = findSavedTechnical(stubbed);
		const review = TECHNICAL_EVALUATION.review.prompt(saved.applicationId);
		const coding = TECHNICAL_EVALUATION.coding.prompt(saved.applicationId);
		expect(interviews.ended).toEqual([
			{ id: saved.id, reason: "covered", endedAt: expect.any(Number) },
		]);
		expect(interviews.evaluations).toEqual([
			{
				interviewId: saved.id,
				version: TECHNICAL_EVALUATION_VERSION,
				report: {
					skipped: null,
					summary: expect.objectContaining({ reason: "covered" }),
					answers: { ...TECHNICAL_ANSWERS.review, ...TECHNICAL_ANSWERS.coding },
					prompts: { review, coding },
				},
				createdAt: expect.any(Number),
			},
		]);
		expect(scores).toEqual([
			expect.objectContaining({
				stage: "technical",
				version: TECHNICAL_SCORE_VERSION,
				score: points(100).units,
				confidence: fraction(1).units,
				flags: [],
			}),
		]);
		const evaluation = usage.filter(({ task }) => task === "technical-evaluation");
		expect(evaluation.map(({ prompt }) => prompt)).toEqual([review, coding]);
		expect(charges.settled).toEqual([findTechnicalCharge(stubbed).id]);
		expect(charges.cancelled).toEqual([]);
		expect(stubbed.calls).not.toContain("judgeScreening");
		expect(stubbed.reports.at(-1)?.phase).toEqual({ name: "technical", sub: "evaluated" });
	});

	it("skips a call that reached neither half: a report with no score, the charge cancelled", async () => {
		const stubbed = stub({
			readTechnicalEvidence: async () => ({
				interviewId: INTERVIEW_ID,
				evidence: buildTechnicalEvidence({
					sections: [],
					solutions: [],
					calls: { review: [], coding: [] },
				}),
			}),
		});
		const { activities, charges, interviews, scores } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			await idle(handle);
			await endAsAgent(handle, stubbed, findSavedTechnical(stubbed).id);
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.calls).not.toContain("judgeTechnical");
		expect(interviews.evaluations.map(({ report }) => report)).toEqual([
			expect.objectContaining({
				skipped: "no-half-judged",
				answers: {},
				prompts: { review: null, coding: null },
			}),
		]);
		expect(scores).toEqual([]);
		expect(charges.settled).toEqual([]);
		expect(charges.cancelled).toEqual([findTechnicalCharge(stubbed).id]);
		expect(stubbed.reports.at(-1)?.phase).toEqual({ name: "technical", sub: "completed" });
	});

	it("leaves the charge pending while Clef fails, and asks again an hour later", async () => {
		let failures = 1;
		const stubbed = stub({
			judgeTechnical: async (judged) => {
				if (failures === 0) return answerAboutTechnical(judged);
				failures -= 1;
				throw ApplicationFailure.nonRetryable("Clef is down", "ClefDown");
			},
		});
		const { activities, charges, interviews } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			await idle(handle);
			await endAsAgent(handle, stubbed, findSavedTechnical(stubbed).id);
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
			expect(interviews.evaluations).toEqual([]);
			expect(charges.settled).toEqual([]);
			expect(charges.cancelled).toEqual([]);

			await env.sleep(EVALUATE_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
		});

		expect(failures).toBe(0);
		expect(interviews.evaluations).toHaveLength(1);
		expect(charges.settled).toEqual([findTechnicalCharge(stubbed).id]);
		expect(stubbed.reports.at(-1)?.phase).toEqual({ name: "technical", sub: "evaluated" });
	});

	it("survives a failure while saving, and tries again in 5 minutes", async () => {
		let failures = 1;
		const stubbed = stub({
			settleCharge: async () => {
				if (failures > 0) {
					failures -= 1;
					throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
				}
			},
		});

		await runMovedToTechnical(stubbed.activities, async (handle) => {
			await idle(handle);
			await endAsAgent(handle, stubbed, findSavedTechnical(stubbed).id);
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
			expect(stubbed.reports.at(-1)?.phase).toEqual({ name: "technical", sub: "invited" });

			await env.sleep(LOOK_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
		});

		expect(failures).toBe(0);
		expect(stubbed.interviews.ended).toHaveLength(2);
		expect(stubbed.interviews.evaluations).toHaveLength(2);
		expect(stubbed.reports.at(-1)?.phase).toEqual({ name: "technical", sub: "evaluated" });
	});

	it("evaluates a fresh run's ended interview with its charge pending, and rests it cut short", async () => {
		const stubbed = stub();

		await runFrom(TECHNICAL_ENDED_PENDING, stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(sortSideBySide(stubbed.calls)).toEqual([
			"endInterview",
			"readTechnicalEvidence",
			"judgeTechnical",
			"saveInterviewEvaluation",
			"loadApplication",
			"recordUsage",
			"saveScore",
			"settleCharge",
			...VIDEO_CALLS,
		]);
		expect(stubbed.charges.settled).toEqual([CHARGE_ID]);
		expect(stubbed.reports.map(({ phase }) => phase)).toEqual([
			{ name: "technical", sub: "abandoned" },
		]);
	});

	it("starts the interview's summary once it is evaluated, and builds its video without waiting for it", async () => {
		const held = holdSummary();
		/** Whether the charge was settled when the summary read its sources. */
		const settledBefore: boolean[] = [];
		const stubbed = stub({
			readTechnicalSummarySources: async () => {
				settledBefore.push(stubbed.charges.settled.includes(CHARGE_ID));
				return TECHNICAL_SUMMARY_SOURCES;
			},
			askForTechnicalSummary: held.ask,
		});
		const technicalSummaryFiles = storage.applications.interviews.technical.prompts.summary;

		await runFrom(TECHNICAL_ENDED_PENDING, stubbed.activities, RESUME, async (handle) => {
			await held.asked;
			expect(await idle(handle)).toBe(true);
			const applicationId = applicationOf(handle);

			// Its video built and the job told, with its summary still unanswered.
			expect(stubbed.interviews.videos).toHaveLength(1);
			expect(stubbed.reports.map(({ phase }) => phase)).toEqual([
				{ name: "technical", sub: "abandoned" },
			]);
			expect(stubbed.summaries.saved).toEqual([]);

			held.release();
			expect(await awaitSummaries(handle)).toEqual([
				summaryWorkflowId({ deployment: "main", applicationId, subject: "technical" }),
			]);
			expect(stubbed.summaries.prompts).toEqual([
				{
					promptKey: technicalSummaryFiles.prompt(applicationId),
					message: renderTechnicalSummaryMessage(brief, TECHNICAL_SUMMARY_SOURCES),
				},
			]);
			expect(stubbed.summaries.saved).toEqual([
				expect.objectContaining({
					subject: "technical",
					answerKey: technicalSummaryFiles.answer(applicationId),
				}),
			]);
		});

		expect(settledBefore).toEqual([true]);
		expect(stubbed.usage).toContainEqual(
			expect.objectContaining({ phase: "interview", task: "technical-summary" }),
		);
	});

	it("logs a summary that fails, and builds the video all the same", async () => {
		const stubbed = stub({
			readTechnicalSummarySources: async () => {
				throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
			},
		});

		await runFrom(TECHNICAL_ENDED_PENDING, stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.summaries.saved).toEqual([]);
		expect(stubbed.calls).toContain("saveVideo");
		expect(logged).toContainEqual(
			expect.objectContaining({ level: "ERROR", message: "Could not write a summary" }),
		);
		expect(stubbed.reports.map(({ phase }) => phase)).toEqual([
			{ name: "technical", sub: "abandoned" },
		]);
	});

	it("cancels the charge when the invitation runs out first", async () => {
		const stubbed = stub();
		const { activities, charges, interviews, closed } = stubbed;

		await runMovedToTechnical(activities, async (handle) => {
			await idle(handle);
			await env.sleep(WEEK_MS);
			await closed;
			expect(await idle(handle)).toBe(true);
		});

		expect(interviews.dormant).toEqual([
			{ id: findSavedTechnical(stubbed).id, endedAt: expect.any(Number) },
		]);
		expect(charges.cancelled).toEqual([findTechnicalCharge(stubbed).id]);
		expect(charges.settled).toEqual([]);
	});
});

/** The phases the job moves a candidate on from. */
const AT_A_GATE: readonly ApplicationIdlePhase[] = [
	{ name: "analysis", sub: "analyzed" },
	{ name: "screening", sub: "evaluated" },
	{ name: "assessment", sub: "submitted" },
	{ name: "assessment", sub: "evaluated" },
];

/**
 * The job, as far as a run can tell: it moves on everyone at a gate, and nobody else. `rested` keeps
 * each phase it is told of.
 */
function askTheJob(rested: ApplicationIdlePhase[]): Activities["signalPhaseReached"] {
	return async (report) => {
		rested.push(report.phase);
		if (!AT_A_GATE.some((phase) => isSamePhase(phase, report.phase))) return;
		const workflow = env.client.workflow.getHandle(runIdOf(report.applicationId));
		await workflow.signal("advance", { from: report.phase });
	};
}

/** Waits for the invitation, has the agent end the call for this reason, and lets the run act on it. */
async function endCall({
	handle,
	stubbed,
	reason,
}: {
	/** The run. */
	handle: Awaited<ReturnType<typeof start>>;
	/** What it runs on. */
	stubbed: ReturnType<typeof stub>;
	/** Why the call ended. */
	reason: InterviewEndReason;
}): Promise<void> {
	await stubbed.invited;
	await idle(handle);
	const interviewId = findSaved(stubbed).id;
	changeRow(stubbed, interviewId, { status: "completed", endReason: reason, endedAt: 1 });
	await handle.signal("interview-changed", { interviewId });
	await stubbed.closed;
	expect(await idle(handle)).toBe(true);
}

/** What a failed activity throws, when no retry would help. */
function failForGood(): never {
	throw ApplicationFailure.nonRetryable("Refused", "ClefRefused");
}

describe("an evaluation that keeps failing", () => {
	it("cancels the charge a day after the interview ended, and rests at completed, its summary started all the same", async () => {
		const stubbed = stub({ judgeScreening: async () => failForGood() });

		await runFrom(buildEndedPending("covered"), stubbed.activities, RESUME, async (handle) => {
			await env.sleep(GIVE_UP_EVALUATING_MS + EVALUATE_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
			expect((await handle.describe()).status.name).toBe("RUNNING");
			expect(await awaitSummaries(handle)).toEqual([
				summaryWorkflowId({
					deployment: "main",
					applicationId: applicationOf(handle),
					subject: "screening",
				}),
			]);
		});

		expect(stubbed.summaryCalls).toEqual(["readScreeningSummarySources"]);
		expect(stubbed.charges.cancelled).toEqual([CHARGE_ID]);
		expect(stubbed.interviews.evaluations).toEqual([]);
		expect(stubbed.reports.map((report) => report.phase)).toEqual([
			{ name: "screening", sub: "completed" },
		]);
	});

	it("tries the cancel again in 5 minutes when it fails", async () => {
		const stubbed = stub({ judgeScreening: async () => failForGood() });
		const failing = failOnce(stubbed.activities, "cancelCharge");

		await runFrom(buildEndedPending("covered"), failing, RESUME, async (handle) => {
			await env.sleep(GIVE_UP_EVALUATING_MS + EVALUATE_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
		});

		expect(logged).toContainEqual(
			expect.objectContaining({ level: "WARN", message: "Could not close the interview" }),
		);
		expect(stubbed.charges.cancelled).toEqual([CHARGE_ID]);
	});

	it("settles nothing for an interview with no charge held", async () => {
		const stubbed = stub({ readPendingCharge: async () => null });

		await runFrom(buildEndedPending("covered"), stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.interviews.evaluations).toHaveLength(1);
		expect(stubbed.charges.settled).toEqual([]);
	});
});

/** These activities, with the one named failing the first time it runs, and only then. */
function failOnce(activities: ReturnType<typeof stub>["activities"], name: string) {
	let failures = 1;
	return Object.fromEntries(
		Object.entries(activities).map(([key, activity]) => [
			key,
			async (...args: unknown[]) => {
				if (key === name && failures > 0) {
					failures -= 1;
					throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
				}
				return activity(...args);
			},
		]),
	);
}

/** The screening stage's scores saved: analysis saves its own. */
function screeningScores({ scores }: Pick<ReturnType<typeof stub>, "scores">): StageScore[] {
	return scores.filter((score) => score.stage === "screening");
}

/** What evaluating the call cost: the plan and the analysis record their own. */
function evaluationUsage({ usage }: Pick<ReturnType<typeof stub>, "usage">): ModelUsage[] {
	return usage.filter((request) => request.task === "screening-evaluation");
}

/** What D1 holds of a screening interview at rest, with its charge resolved under CHARGE_ID. */
function buildRested(
	status: StoredCharge["status"],
	held: Pick<ApplicationFullState, "screening" | "screeningEvaluated">,
): ApplicationFullState {
	return {
		...ANALYZED,
		charges: [...ANALYZED.charges, { id: CHARGE_ID, stage: "screening", status }],
		...held,
	};
}

/** Each rest of the screening interview, and what D1 holds of one there. */
const SCREENING_RESTS: [ApplicationIdlePhase["sub"], ApplicationFullState][] = [
	[
		"evaluated",
		buildRested("settled", {
			screening: { status: "completed", id: INTERVIEW_ID, endReason: "out-of-time", video: VIDEO },
			screeningEvaluated: true,
		}),
	],
	[
		"abandoned",
		buildRested("settled", {
			screening: {
				status: "completed",
				id: INTERVIEW_ID,
				endReason: "candidate-asked",
				video: VIDEO,
			},
			screeningEvaluated: true,
		}),
	],
	[
		"completed",
		buildRested("cancelled", {
			screening: { status: "completed", id: INTERVIEW_ID, endReason: "covered", video: VIDEO },
			screeningEvaluated: false,
		}),
	],
	[
		"dormant",
		buildRested("cancelled", {
			screening: { status: "dormant", id: INTERVIEW_ID },
			screeningEvaluated: false,
		}),
	],
	["uninvited", buildRested("cancelled", { screening: null, screeningEvaluated: false })],
];

describe("the screening interview's evaluation", () => {
	beforeEach(() => {
		logged.length = 0;
	});

	it.each(["covered", "out-of-time"] as const)(
		"keeps the report, the score and the cost of a call ended %s, settles, and the job moves them on",
		async (reason) => {
			const rested: ApplicationIdlePhase[] = [];
			const stubbed = stub({ signalPhaseReached: askTheJob(rested) });

			await run(stubbed.activities, APPLIED, async (handle) => {
				await endCall({ handle, stubbed, reason });
			});

			const saved = findSaved(stubbed);
			const prompt = storage.applications.interviews.screening.prompts.evaluation.prompt(
				saved.applicationId,
			);
			expect(stubbed.interviews.evaluations).toEqual([
				{
					interviewId: saved.id,
					version: EVALUATION_VERSION,
					report: {
						skipped: null,
						summary: {
							reason,
							must: { done: 1, total: 2 },
							talkedMs: TALKED_MS,
							transcripts: { read: 1, lost: 1 },
						},
						answers: screeningAnswers,
						prompt,
					},
					createdAt: expect.any(Number),
				},
			]);
			expect(screeningScores(stubbed)).toEqual([
				expect.objectContaining({
					applicationId: saved.applicationId,
					version: SCREENING_SCORE_VERSION,
					score: SCREENING_SCORE,
					confidence: SCREENING_CONFIDENCE,
					flags: [],
				}),
			]);
			expect(evaluationUsage(stubbed)).toEqual([
				expect.objectContaining({
					phase: "interview",
					provider: "cloudflare",
					model: "clef",
					inputTokens: TOKENS.screening,
					prompt,
					costUsd: expect.closeTo(EVALUATION_COST_USD, 9),
				}),
			]);
			expect(stubbed.charges.settled).toContain(heldFor(stubbed.charges, "screening").at(0)?.id);
			expect(stubbed.charges.cancelled).toEqual([]);
			expect(rested).toEqual([
				{ name: "analysis", sub: "analyzed" },
				{ name: "screening", sub: "invited" },
				{ name: "screening", sub: "evaluated" },
				{ name: "assessment", sub: "invited" },
			]);
			expect(stubbed.assessment.assigned).toHaveLength(1);
		},
	);

	it.each(["candidate-left", "candidate-asked"] as const)(
		"keeps the same of a call ended %s and settles, but rests at abandoned, where the job leaves them",
		async (reason) => {
			const rested: ApplicationIdlePhase[] = [];
			const stubbed = stub({ signalPhaseReached: askTheJob(rested) });

			await run(stubbed.activities, APPLIED, async (handle) => {
				await endCall({ handle, stubbed, reason });
			});

			expect(stubbed.interviews.evaluations.at(0)?.report).toMatchObject({
				skipped: null,
				summary: { reason },
				answers: screeningAnswers,
			});
			expect(screeningScores(stubbed)).toHaveLength(1);
			expect(evaluationUsage(stubbed)).toHaveLength(1);
			expect(stubbed.charges.settled).toContain(heldFor(stubbed.charges, "screening").at(0)?.id);
			expect(stubbed.charges.cancelled).toEqual([]);
			expect(rested.at(-1)).toEqual({ name: "screening", sub: "abandoned" });
			expect(stubbed.assessment.assigned).toEqual([]);
		},
	);

	it.each<[string, () => Partial<ScreeningEvidence>, InterviewEndReason, ScreeningSkipReason]>([
		[
			"no question done",
			() => ({ sections: [buildSection([buildQuestion()])] }),
			"covered",
			"no-question-done",
		],
		["no transcript", () => ({ calls: [] }), "out-of-time", "no-transcript"],
		["a transcript with no line in it", () => ({ calls: [[]] }), "candidate-left", "no-transcript"],
	])(
		"asks nothing with %s: a skipped report, no score, no cost, the charge cancelled, no gate",
		async (_, fields, reason, skipped) => {
			const rested: ApplicationIdlePhase[] = [];
			const stubbed = stub({
				signalPhaseReached: askTheJob(rested),
				readScreeningEvidence: async () => ({
					interviewId: findSaved(stubbed).id,
					evidence: buildEvidence(fields()),
				}),
			});

			await run(stubbed.activities, APPLIED, async (handle) => {
				await endCall({ handle, stubbed, reason });
			});

			expect(stubbed.interviews.evaluations.at(0)?.report).toEqual({
				skipped,
				summary: expect.objectContaining({ reason }),
				answers: {},
				prompt: null,
			});
			expect(stubbed.calls).not.toContain("judgeScreening");
			expect(screeningScores(stubbed)).toEqual([]);
			expect(evaluationUsage(stubbed)).toEqual([]);
			const charge = heldFor(stubbed.charges, "screening").at(0)?.id;
			expect(stubbed.charges.cancelled).toEqual([charge]);
			expect(stubbed.charges.settled).not.toContain(charge);
			expect(rested.at(-1)).toEqual({ name: "screening", sub: "completed" });
			expect(stubbed.assessment.assigned).toEqual([]);
		},
	);

	it.each(["readScreeningEvidence", "judgeScreening"])(
		"stays evaluating when %s fails, keeping no report, the charge pending, and tries again an hour later",
		async (name) => {
			const stubbed = stub();
			const failing = failOnce(stubbed.activities, name);

			await runFrom(buildEndedPending("covered"), failing, RESUME, async (handle) => {
				expect(await idle(handle)).toBe(true);
				expect((await handle.describe()).status.name).toBe("RUNNING");
				expect(logged).toContainEqual(
					expect.objectContaining({
						level: "ERROR",
						message: "Could not evaluate the interview",
						meta: expect.objectContaining({ id: INTERVIEW_ID }),
					}),
				);
				expect(stubbed.interviews.evaluations).toEqual([]);
				expect(screeningScores(stubbed)).toEqual([]);
				expect(evaluationUsage(stubbed)).toEqual([]);
				expect(stubbed.charges.settled).toEqual([]);
				expect(stubbed.charges.cancelled).toEqual([]);
				expect(stubbed.reports).toEqual([]);

				await env.sleep(LOOK_AGAIN_MS);
				expect(await idle(handle)).toBe(true);
				expect(stubbed.interviews.evaluations).toEqual([]);

				await env.sleep(EVALUATE_AGAIN_MS);
				expect(await idle(handle)).toBe(true);
			});

			expect(stubbed.interviews.evaluations).toHaveLength(1);
			expect(stubbed.charges.settled).toEqual([CHARGE_ID]);
			expect(stubbed.reports.map((report) => report.phase)).toEqual([
				{ name: "screening", sub: "evaluated" },
			]);
		},
	);

	it("moves them on by itself once Clef answers again, after failing however many times", async () => {
		let down = true;
		const rested: ApplicationIdlePhase[] = [];
		const stubbed = stub({
			signalPhaseReached: askTheJob(rested),
			judgeScreening: async (call) => {
				if (down) failForGood();
				return answerAboutCall(call);
			},
		});

		await run(stubbed.activities, APPLIED, async (handle) => {
			await endCall({ handle, stubbed, reason: "covered" });
			await env.sleep(EVALUATE_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
			expect(stubbed.interviews.evaluations).toEqual([]);
			expect(rested.at(-1)).toEqual({ name: "screening", sub: "invited" });

			down = false;
			await env.sleep(EVALUATE_AGAIN_MS);
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.interviews.evaluations).toHaveLength(1);
		expect(stubbed.charges.settled).toContain(heldFor(stubbed.charges, "screening").at(0)?.id);
		expect(rested.slice(-2)).toEqual([
			{ name: "screening", sub: "evaluated" },
			{ name: "assessment", sub: "invited" },
		]);
		expect(stubbed.assessment.assigned).toHaveLength(1);
	});

	it.each([
		"endInterview",
		"saveInterviewEvaluation",
		"loadApplication",
		"saveScore",
		"recordUsage",
		"settleCharge",
	])(
		"stays evaluating when %s fails, never failing the run, and tries again 5 minutes later",
		async (name) => {
			const stubbed = stub();
			const failing = failOnce(stubbed.activities, name);

			await runFrom(buildEndedPending("covered"), failing, RESUME, async (handle) => {
				expect(await idle(handle)).toBe(true);
				expect((await handle.describe()).status.name).toBe("RUNNING");
				expect(logged).toContainEqual(
					expect.objectContaining({ level: "WARN", message: "Could not close the interview" }),
				);
				expect(stubbed.reports).toEqual([]);
				expect(stubbed.charges.settled).toEqual([]);

				await env.sleep(LOOK_AGAIN_MS);
				expect(await idle(handle)).toBe(true);
			});

			expect(stubbed.interviews.evaluations.at(-1)?.report).toMatchObject({ skipped: null });
			expect(stubbed.charges.settled).toEqual([CHARGE_ID]);
			expect(stubbed.charges.cancelled).toEqual([]);
			expect(stubbed.reports.map((report) => report.phase)).toEqual([
				{ name: "screening", sub: "evaluated" },
			]);
		},
	);

	it.each(["saveInterviewEvaluation", "cancelCharge"])(
		"stays evaluating when %s fails on a skipped call, and tries again 5 minutes later",
		async (name) => {
			const stubbed = stub({
				readScreeningEvidence: async () => ({
					interviewId: INTERVIEW_ID,
					evidence: buildEvidence({ calls: [] }),
				}),
			});
			const failing = failOnce(stubbed.activities, name);

			await runFrom(buildEndedPending("covered"), failing, RESUME, async (handle) => {
				expect(await idle(handle)).toBe(true);
				expect((await handle.describe()).status.name).toBe("RUNNING");
				expect(stubbed.reports).toEqual([]);
				expect(stubbed.charges.cancelled).toEqual([]);

				await env.sleep(LOOK_AGAIN_MS);
				expect(await idle(handle)).toBe(true);
			});

			expect(stubbed.interviews.evaluations.at(-1)?.report).toMatchObject({
				skipped: "no-transcript",
			});
			expect(stubbed.charges.cancelled).toEqual([CHARGE_ID]);
			expect(stubbed.reports.map((report) => report.phase)).toEqual([
				{ name: "screening", sub: "completed" },
			]);
		},
	);

	it("settles last, after the report, the score and the cost, then builds the video", async () => {
		const stubbed = stub();

		await runFrom(buildEndedPending("covered"), stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(sortSideBySide(stubbed.calls)).toEqual([...EVALUATION_CALLS, ...VIDEO_CALLS]);
	});

	it("starts the interview's summary once it is evaluated, and builds its video without waiting for it", async () => {
		const held = holdSummary();
		/** Whether the charge was settled when the summary read its sources. */
		const settledBefore: boolean[] = [];
		const stubbed = stub({
			readScreeningSummarySources: async () => {
				settledBefore.push(stubbed.charges.settled.includes(CHARGE_ID));
				return SCREENING_SUMMARY_SOURCES;
			},
			askForScreeningSummary: held.ask,
		});
		const screeningSummaryFiles = storage.applications.interviews.screening.prompts.summary;

		await runFrom(buildEndedPending("covered"), stubbed.activities, RESUME, async (handle) => {
			await held.asked;
			expect(await idle(handle)).toBe(true);
			const applicationId = applicationOf(handle);

			// Its video built and the job told, with its summary still unanswered.
			expect(stubbed.interviews.videos).toHaveLength(1);
			expect(stubbed.reports.map((report) => report.phase)).toEqual([
				{ name: "screening", sub: "evaluated" },
			]);
			expect(stubbed.summaries.saved).toEqual([]);

			held.release();
			expect(await awaitSummaries(handle)).toEqual([
				summaryWorkflowId({ deployment: "main", applicationId, subject: "screening" }),
			]);
			expect(stubbed.summaries.prompts).toEqual([
				{
					promptKey: screeningSummaryFiles.prompt(applicationId),
					message: renderScreeningSummaryMessage(brief, SCREENING_SUMMARY_SOURCES),
				},
			]);
			expect(stubbed.summaries.saved).toEqual([
				expect.objectContaining({
					subject: "screening",
					answerKey: screeningSummaryFiles.answer(applicationId),
				}),
			]);
		});

		expect(settledBefore).toEqual([true]);
		expect(stubbed.usage).toContainEqual(
			expect.objectContaining({ phase: "interview", task: "screening-summary" }),
		);
	});

	it("logs a summary that fails, and builds the video all the same", async () => {
		const stubbed = stub({
			readScreeningSummarySources: async () => {
				throw ApplicationFailure.nonRetryable("D1 is down", "DatabaseDown");
			},
		});

		await runFrom(buildEndedPending("covered"), stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.summaries.saved).toEqual([]);
		expect(stubbed.calls).toContain("saveVideo");
		expect(logged).toContainEqual(
			expect.objectContaining({ level: "ERROR", message: "Could not write a summary" }),
		);
		expect(stubbed.reports.map((report) => report.phase)).toEqual([
			{ name: "screening", sub: "evaluated" },
		]);
	});

	it("cancels last, after the report", async () => {
		const stubbed = stub({
			readScreeningEvidence: async () => ({
				interviewId: INTERVIEW_ID,
				evidence: buildEvidence({ sections: [] }),
			}),
		});

		await runFrom(buildEndedPending("covered"), stubbed.activities, RESUME, async (handle) => {
			expect(await idle(handle)).toBe(true);
		});

		expect(stubbed.calls).toEqual([
			"endInterview",
			"readScreeningEvidence",
			"saveInterviewEvaluation",
			"cancelCharge",
			...VIDEO_CALLS,
		]);
	});

	it.each(SCREENING_RESTS)(
		"has a fresh run rest at %s, doing nothing, and tell the job",
		async (sub, dbState) => {
			const stubbed = stub();

			await runFrom(dbState, stubbed.activities, RESUME, async (handle) => {
				expect(await idle(handle)).toBe(true);
			});

			expect(stubbed.calls).toEqual([]);
			expect(stubbed.reports.map((report) => report.phase)).toEqual([{ name: "screening", sub }]);
		},
	);

	it.each(SCREENING_RESTS)(
		"moves a candidate at %s on to the assessment when someone advances them by hand",
		async (sub, dbState) => {
			const stubbed = stub();
			const advance: Signalled = ["advance", { from: { name: "screening", sub } }];

			await runFrom(dbState, stubbed.activities, advance, async (handle) => {
				expect(await idle(handle)).toBe(true);
			});

			expect(stubbed.assessment.assigned).toHaveLength(1);
			expect(stubbed.assessment.emails).toEqual([{ template: "assessment-invitation" }]);
		},
	);
});
