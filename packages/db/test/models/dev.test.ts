import { newUserId } from "@test/fixtures";
import { type Applied, application } from "@test/seed";
import {
	type ApplicationId,
	egp,
	fraction,
	newInterviewId,
	newInterviewQuestionId,
	newNoteId,
	newSectionId,
	newTransactionId,
	newUsageId,
	PRICE_BY_STAGE,
	points,
	storage,
} from "@xhire/common";
import { describe, expect, it } from "vitest";

/** Each interview's folder, whose prompts tell one interview's plan requests from the other's. */
const INTERVIEWS = storage.applications.interviews;

import { db } from "@/db";
import { Analyses } from "@/models/analyses";
import { Applications } from "@/models/applications";
import { Evaluations } from "@/models/assessments/evaluations";
import { Submissions } from "@/models/assessments/submissions";
import { Dev } from "@/models/dev";
import { Interviews } from "@/models/interviews";
import { Linkedin } from "@/models/linkedin";
import { Scores } from "@/models/scores";
import { Summaries } from "@/models/summaries";
import { Transactions } from "@/models/transactions";
import { Usage } from "@/models/usage";
import { SUMMARY_SUBJECTS } from "@/schemas/summaries";

/** An id that is no UUID, as an untyped caller could send it. */
const MALFORMED_APPLICATION = JSON.parse('"nope"');

const dev = new Dev();
const applications = new Applications();
const evaluations = new Evaluations();
const interviews = new Interviews();
const linkedin = new Linkedin();
const scores = new Scores();
const summaries = new Summaries();
const analyses = new Analyses();
const submissions = new Submissions();
const transactions = new Transactions();
const usage = new Usage();

/** A week, in ms. */
const WEEK_MS = 7 * 24 * 3_600_000;

/** The subjects left summarised once the technical interview is undone, in name order. */
const ALL_BUT_TECHNICAL = ["assessment", "cv", "github", "linkedin", "screening"];

/** The credit each test's organisation is granted, in credits. */
const GRANT = egp(500).units;

/** Grants the application's organisation GRANT credits, enough for every stage's charge. */
async function granted({ orgId }: Applied): Promise<void> {
	await transactions.grant({
		orgId,
		actorId: newUserId(),
		amount: GRANT,
		note: "Test",
	});
}

/**
 * What the application workflow writes for an application up to the end of the interview: what
 * analysis scraped and found, its charges (analysis settled, the interview's pending), what its
 * request cost, and the interview it invited the candidate to, with one question.
 */
async function interviewed({ orgId, jobId, applicationId }: Applied): Promise<void> {
	await linkedin.keep({
		applicationId,
		fetchedAt: 1,
		profile: {
			username: "galal-ahmed",
			headline: null,
			about: null,
			photo: null,
			registeredAt: null,
			raw: { publicIdentifier: "galal-ahmed" },
		},
		positions: [],
		schools: [],
		skills: [{ name: "Go", raw: { name: "Go" } }],
		recommendations: [],
		posts: [],
		comments: [],
	});
	await analyses.save({
		applicationId,
		source: "cv",
		version: 1,
		createdAt: 1,
		report: { skipped: null, answers: {}, prompt: null },
	});
	const analysis = await transactions.hold({
		id: newTransactionId(),
		applicationId,
		stage: "analysis",
	});
	if (analysis === null) throw new Error("the analysis should be held");
	await transactions.settle(analysis.id);
	await transactions.hold({ id: newTransactionId(), applicationId, stage: "screening" });
	await usage.record([
		{
			id: newUsageId(),
			orgId,
			jobId,
			applicationId,
			sessionId: null,
			phase: "analysis",
			task: "cv",
			provider: "cloudflare",
			model: "clef",
			mode: "direct",
			inputTokens: 1_000,
			outputTokens: 0,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			audioMs: 0,
			characters: 0,
			inputPrice: 0.24,
			outputPrice: 0,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			audioPrice: 0,
			characterPrice: 0,
			costUsd: 0.00024,
			prompt: `prompts/${applicationId}/cv.txt`,
			createdAt: 1,
		},
	]);
	await interviews.invite({
		id: newInterviewId(),
		applicationId,
		kind: "screening",
		plan: `interviews/${applicationId}/plan.json`,
		invitedAt: 1,
		expiresAt: 1 + WEEK_MS,
		sections: [
			{
				id: newSectionId(),
				name: "resume-walkthrough",
				position: 0,
				questions: [
					{
						id: newInterviewQuestionId(),
						position: 0,
						question: "Walk me through your work on refunds at Paymob.",
						priority: "must",
						minutes: 3,
						followUps: [],
						listenFor: [],
						code: null,
						truth: null,
					},
				],
			},
		],
	});
}

/**
 * What the application workflow writes for the assessment after that: the assignment, the
 * submission's charge, what evaluating it found, and what that cost.
 */
async function assessed({ orgId, jobId, applicationId }: Applied): Promise<void> {
	await submissions.assign({ applicationId, assignedAt: 1 });
	await transactions.hold({ id: newTransactionId(), applicationId, stage: "assessment" });
	await evaluations.save({
		applicationId,
		version: 1,
		createdAt: 1,
		report: { skipped: "unreadable", rubric: [], summary: null, answers: {}, prompt: null },
	});
	await usage.record([
		{
			id: newUsageId(),
			orgId,
			jobId,
			applicationId,
			sessionId: null,
			phase: "assessment",
			task: "assessment",
			provider: "cloudflare",
			model: "clef",
			mode: "direct",
			inputTokens: 1_000,
			outputTokens: 0,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			audioMs: 0,
			characters: 0,
			inputPrice: 0.24,
			outputPrice: 0,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			audioPrice: 0,
			characterPrice: 0,
			costUsd: 0.00024,
			prompt: `prompts/${applicationId}/assessment.txt`,
			createdAt: 1,
		},
	]);
}

/** Everything the application workflow writes for an application, as a full run leaves it. */
async function worked(applied: Applied): Promise<void> {
	await interviewed(applied);
	await assessed(applied);
}

/** What the interview's plan cost, as the workflow records it once Sonnet answers. */
async function planned({ orgId, jobId, applicationId }: Applied): Promise<void> {
	await usage.record([
		{
			id: newUsageId(),
			orgId,
			jobId,
			applicationId,
			sessionId: null,
			phase: "interview",
			task: "interview-plan",
			provider: "anthropic",
			model: "claude-sonnet-5-5",
			mode: "direct",
			inputTokens: 1_000,
			outputTokens: 100,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			audioMs: 0,
			characters: 0,
			inputPrice: 2,
			outputPrice: 10,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			audioPrice: 0,
			characterPrice: 0,
			costUsd: 0.003,
			prompt: INTERVIEWS.screening.prompts.plan.prompt(applicationId),
			createdAt: 1,
		},
	]);
}

/**
 * What the screening interview's call cost, as the agent records it while the call goes on
 * (agents/src/usage.ts): its speech-to-text, Claude and voice, in the interview's phase.
 */
async function called({ orgId, jobId, applicationId }: Applied): Promise<void> {
	const none = {
		inputTokens: 0,
		outputTokens: 0,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
		audioMs: 0,
		characters: 0,
		inputPrice: 0,
		outputPrice: 0,
		cacheWritePrice: 0,
		cacheReadPrice: 0,
		audioPrice: 0,
		characterPrice: 0,
	};
	const call = {
		orgId,
		jobId,
		applicationId,
		sessionId: null,
		phase: "interview",
		task: "screening-interview",
		mode: "direct",
		prompt: null,
		createdAt: 2,
	} as const;
	await usage.record([
		{
			...none,
			...call,
			id: newUsageId(),
			provider: "elevenlabs",
			model: "elevenlabs/scribe-v2-realtime",
			audioMs: 5_000,
			audioPrice: 0.0065,
			costUsd: 0.000542,
		},
		{
			...none,
			...call,
			id: newUsageId(),
			provider: "anthropic",
			model: "claude-haiku-5-5",
			inputTokens: 1_000,
			inputPrice: 0.1,
			costUsd: 0.0001,
		},
		{
			...none,
			...call,
			id: newUsageId(),
			provider: "elevenlabs",
			model: "elevenlabs/eleven-v4-turbo",
			characters: 250,
			characterPrice: 0.04,
			costUsd: 0.01,
		},
	]);
}

/** How many rows of each table the workflow writes to hold the application. */
async function rowsOf(applicationId: ApplicationId) {
	const count = async (
		table:
			| "linkedinProfiles"
			| "analyses"
			| "interviews"
			| "assessmentSubmissions"
			| "assessmentEvaluations"
			| "modelUsage"
			| "transactions",
	) => {
		const rows = await db
			.selectFrom(table)
			.select("applicationId")
			.where("applicationId", "=", applicationId)
			.execute();
		return rows.length;
	};
	const questions = await db
		.selectFrom("interviewQuestions")
		.innerJoin("interviewSections", "interviewSections.id", "interviewQuestions.sectionId")
		.innerJoin("interviews", "interviews.id", "interviewSections.interviewId")
		.select("interviewQuestions.id")
		.where("interviews.applicationId", "=", applicationId)
		.execute();
	return {
		linkedin: await count("linkedinProfiles"),
		analyses: await count("analyses"),
		interviews: await count("interviews"),
		questions: questions.length,
		submissions: await count("assessmentSubmissions"),
		evaluations: await count("assessmentEvaluations"),
		usage: await count("modelUsage"),
		transactions: await count("transactions"),
	};
}

/** Writes a summary of every subject of the application. */
async function summarize(applicationId: ApplicationId): Promise<void> {
	await Promise.all(
		SUMMARY_SUBJECTS.map((subject) =>
			summaries.save({
				applicationId,
				subject,
				version: 1,
				textByLocale: { en: "What it found." },
				createdAt: 1,
			}),
		),
	);
}

/** The subjects the application still has a summary of, in name order. */
async function readSummarized(applicationId: ApplicationId) {
	const found = await summaries.ofApplication(applicationId);
	return found.map(({ subject }) => subject).sort();
}

describe("what a rewind does to the summaries", () => {
	/** An application summarised at every stage. */
	async function summarized(): Promise<Applied> {
		const applied = await application();
		await summarize(applied.applicationId);
		return applied;
	}

	it("deletes them all, going back to candidate analysis", async () => {
		const { applicationId } = await summarized();

		await dev.rewindToCandidateAnalysis(applicationId);

		expect(await readSummarized(applicationId)).toEqual([]);
	});

	it("keeps analysis's, going back to before the screening interview's plan", async () => {
		const { applicationId } = await summarized();

		await dev.rewindPreScreeningPlan(applicationId);

		expect(await readSummarized(applicationId)).toEqual(["cv", "github", "linkedin"]);
	});

	it("keeps analysis's, going back to the screening interview's invitation", async () => {
		const applied = await summarized();
		await granted(applied);
		await interviewed(applied);

		await dev.rewindPostScreeningInterviewInvitation({
			applicationId: applied.applicationId,
			now: 1,
		});

		expect(await readSummarized(applied.applicationId)).toEqual(["cv", "github", "linkedin"]);
	});

	it("keeps analysis's, going back to before the screening interview's evaluation", async () => {
		const applied = await summarized();
		await heldToTheEnd(applied);

		await dev.rewindPreScreeningEvaluation(applied.applicationId);

		expect(await readSummarized(applied.applicationId)).toEqual(["cv", "github", "linkedin"]);
	});

	it("keeps analysis's and the screening interview's, going back to the assessment", async () => {
		const { applicationId } = await summarized();

		await dev.rewindToAssessment(applicationId);

		expect(await readSummarized(applicationId)).toEqual(["cv", "github", "linkedin", "screening"]);
	});

	it("deletes only the technical interview's, going back to before its plan", async () => {
		const { applicationId } = await summarized();

		await dev.rewindPreTechnicalPlan(applicationId);

		expect(await readSummarized(applicationId)).toEqual(ALL_BUT_TECHNICAL);
	});
});

describe("what a rewind does to the scores", () => {
	/** An application scored at analysis and at the assessment. */
	async function scored(): Promise<Applied> {
		const applied = await application();
		const score = {
			applicationId: applied.applicationId,
			version: 1,
			score: points(50).units,
			confidence: fraction(1).units,
			parts: [],
			flags: [],
			createdAt: 1,
		};
		await scores.save({ ...score, stage: "analysis" });
		await scores.save({ ...score, stage: "assessment" });
		return applied;
	}

	it("deletes the assessment's and keeps analysis's, going back to before the screening interview's plan", async () => {
		const { applicationId } = await scored();

		await dev.rewindPreScreeningPlan(applicationId);

		expect(await scores.get(applicationId, "analysis")).not.toBeNull();
		expect(await scores.get(applicationId, "assessment")).toBeNull();
	});

	it("deletes the assessment's and keeps analysis's, going back to the invitation", async () => {
		const applied = await scored();
		await granted(applied);
		await interviewed(applied);

		await dev.rewindPostScreeningInterviewInvitation({
			applicationId: applied.applicationId,
			now: 1,
		});

		expect(await scores.get(applied.applicationId, "analysis")).not.toBeNull();
		expect(await scores.get(applied.applicationId, "assessment")).toBeNull();
	});

	it("deletes the assessment's and keeps analysis's, going back to the assessment", async () => {
		const { applicationId } = await scored();

		await dev.rewindToAssessment(applicationId);

		expect(await scores.get(applicationId, "analysis")).not.toBeNull();
		expect(await scores.get(applicationId, "assessment")).toBeNull();
	});
});

describe("Dev.deleteApplication", () => {
	it("deletes the application and every row on it, freeing the credit its charges took", async () => {
		const applied = await application();
		await granted(applied);
		await worked(applied);
		await called(applied);

		await dev.deleteApplication(applied.applicationId);

		expect(await applications.byId(applied.applicationId)).toBeNull();
		expect(await rowsOf(applied.applicationId)).toEqual({
			linkedin: 0,
			analyses: 0,
			interviews: 0,
			questions: 0,
			submissions: 0,
			evaluations: 0,
			usage: 0,
			transactions: 0,
		});
		expect(await transactions.readBalance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: GRANT,
			held: 0,
			available: GRANT,
		});
		// Counted by organisation, as a row its deletion had only nulled would no longer name the application.
		const usageLeft = await db
			.selectFrom("modelUsage")
			.select("id")
			.where("orgId", "=", applied.orgId)
			.execute();
		expect(usageLeft).toEqual([]);
	});

	it("leaves another application of the same job as it was", async () => {
		const applied = await application();
		await granted(applied);
		const other = await application(applied.orgId);
		await worked(applied);
		await worked(other);
		const before = await rowsOf(other.applicationId);

		await dev.deleteApplication(applied.applicationId);

		expect(await rowsOf(other.applicationId)).toEqual(before);
		expect(await applications.byId(other.applicationId)).not.toBeNull();
	});

	it("does nothing for an application already gone, and refuses an id no uuid", async () => {
		const { applicationId } = await application();

		await dev.deleteApplication(applicationId);
		await dev.deleteApplication(applicationId);

		expect(await applications.byId(applicationId)).toBeNull();
		await expect(dev.deleteApplication(MALFORMED_APPLICATION)).rejects.toThrow();
	});
});

describe("Dev.rewindToCandidateAnalysis", () => {
	it("deletes the application's score, so a flag does not outlive the rewind", async () => {
		const { applicationId } = await application();
		await scores.save({
			applicationId,
			stage: "analysis",
			version: 1,
			score: points.zero.units,
			confidence: fraction.zero.units,
			parts: [],
			flags: ["empty-github"],
			createdAt: 1,
		});

		await dev.rewindToCandidateAnalysis(applicationId);

		expect(await scores.get(applicationId, "analysis")).toBeNull();
	});

	it("deletes everything the workflow wrote for the application, keeping the application", async () => {
		const applied = await application();
		await granted(applied);
		await worked(applied);
		await called(applied);

		await dev.rewindToCandidateAnalysis(applied.applicationId);

		expect(await rowsOf(applied.applicationId)).toEqual({
			linkedin: 0,
			analyses: 0,
			interviews: 0,
			questions: 0,
			submissions: 0,
			evaluations: 0,
			usage: 0,
			transactions: 0,
		});
		expect(await applications.byId(applied.applicationId)).not.toBeNull();
		// The charges are gone, so the credit they took is free again; the grant stays.
		expect(await transactions.readBalance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: GRANT,
			held: 0,
			available: GRANT,
		});
	});

	it("leaves another application of the same job as it was", async () => {
		const applied = await application();
		await granted(applied);
		const other = await application(applied.orgId);
		await worked(applied);
		await worked(other);
		const before = await rowsOf(other.applicationId);

		await dev.rewindToCandidateAnalysis(applied.applicationId);

		expect(await rowsOf(other.applicationId)).toEqual(before);
		expect(before).toEqual({
			linkedin: 1,
			analyses: 1,
			interviews: 1,
			questions: 1,
			submissions: 1,
			evaluations: 1,
			usage: 2,
			transactions: 3,
		});
	});

	it("does nothing for an application the workflow wrote nothing for, and refuses an id no uuid", async () => {
		const { applicationId } = await application();

		await dev.rewindToCandidateAnalysis(applicationId);

		expect(await applications.byId(applicationId)).not.toBeNull();
		await expect(dev.rewindToCandidateAnalysis(MALFORMED_APPLICATION)).rejects.toThrow();
	});
});

/** The cost of a model request made for this application, under `task`, reading `prompt`. */
async function recordSpending({
	applied,
	task,
	prompt,
}: {
	applied: Applied;
	task: "interview-plan" | "technical-interview" | "technical-evaluation";
	prompt: string;
}): Promise<void> {
	await usage.record([
		{
			id: newUsageId(),
			orgId: applied.orgId,
			jobId: applied.jobId,
			applicationId: applied.applicationId,
			sessionId: null,
			phase: "interview",
			task,
			provider: "anthropic",
			model: "claude-sonnet-5-5",
			mode: "batch",
			inputTokens: 1_000,
			outputTokens: 0,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			audioMs: 0,
			characters: 0,
			inputPrice: 0.24,
			outputPrice: 0,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			audioPrice: 0,
			characterPrice: 0,
			costUsd: 0.00024,
			prompt,
			createdAt: 1,
		},
	]);
}

/** The technical interview, after the screening one: its charge held, and its invitation. */
async function technical({ applicationId }: Applied): Promise<void> {
	await transactions.hold({ id: newTransactionId(), applicationId, stage: "technical" });
	await interviews.invite({
		id: newInterviewId(),
		applicationId,
		kind: "technical",
		plan: `interviews/${applicationId}/technical.json`,
		invitedAt: 2,
		expiresAt: 2 + WEEK_MS,
		sections: [],
	});
}

describe("Dev.rewindPreScreeningPlan", () => {
	it("deletes both interviews, the assessment, their plans' and calls' cost and their charges, keeping what analysis wrote", async () => {
		const applied = await application();
		await transactions.grant({
			orgId: applied.orgId,
			actorId: newUserId(),
			amount: egp(500).units,
			note: "Test",
		});
		await worked(applied);
		await planned(applied);
		await called(applied);
		await technical(applied);
		// Analysis's request, the assessment's, the plan's, and the call's three.
		expect(await rowsOf(applied.applicationId)).toMatchObject({
			interviews: 2,
			submissions: 1,
			evaluations: 1,
			usage: 6,
			transactions: 4,
		});

		await dev.rewindPreScreeningPlan(applied.applicationId);

		expect(await rowsOf(applied.applicationId)).toEqual({
			linkedin: 1,
			analyses: 1,
			interviews: 0,
			questions: 0,
			submissions: 0,
			evaluations: 0,
			usage: 1,
			transactions: 1,
		});
		// The interviews' charges are gone, so only analysis's settled 800 piastres are spent:
		// 50,000 − 800 = 49,200, none of it held.
		expect(await transactions.readBalance(applied.orgId)).toEqual({
			orgId: applied.orgId,
			balance: 50_000 - PRICE_BY_STAGE.analysis.units,
			held: 0,
			available: 50_000 - PRICE_BY_STAGE.analysis.units,
		});
	});

	it("refuses an id no uuid", async () => {
		await expect(dev.rewindPreScreeningPlan(MALFORMED_APPLICATION)).rejects.toThrow();
	});
});

/**
 * A screening interview held to the end: its plan's cost, under its prompt, one question asked and
 * answered, a note, the interview ended and its charge settled; then the call's cost, the
 * assessment and the technical interview after it. Gives the interview and its charge.
 */
async function heldToTheEnd(applied: Applied) {
	await granted(applied);
	await worked(applied);
	await called(applied);
	await technical(applied);
	const { applicationId } = applied;
	const screening = await interviews.readByKind({ applicationId, kind: "screening" });
	if (screening === null) throw new Error("the screening interview should be invited");
	await usage.record([
		{
			id: newUsageId(),
			orgId: applied.orgId,
			jobId: applied.jobId,
			applicationId,
			sessionId: null,
			phase: "interview",
			task: "interview-plan",
			provider: "anthropic",
			model: "claude-sonnet-5-5",
			mode: "direct",
			inputTokens: 1_000,
			outputTokens: 100,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
			audioMs: 0,
			characters: 0,
			inputPrice: 2,
			outputPrice: 10,
			cacheWritePrice: 0,
			cacheReadPrice: 0,
			audioPrice: 0,
			characterPrice: 0,
			costUsd: 0.003,
			prompt: INTERVIEWS.screening.prompts.plan.prompt(applicationId),
			createdAt: 1,
		},
	]);
	const [section] = await interviews.readSections(screening.id);
	const [question] = section?.questions ?? [];
	if (question === undefined) throw new Error("the interview should have a question");
	await interviews.markOpened({ id: screening.id, openedAt: 5 });
	await interviews.join({ id: screening.id, now: 10 });
	await interviews.saveSession({
		roomSid: `RM_${screening.id}`,
		interviewId: screening.id,
		openedAt: 10,
		seenAt: 30,
		closeReason: "user-initiated",
	});
	await interviews.startQuestion({
		interviewId: screening.id,
		questionId: question.id,
		startedAt: 10,
	});
	await interviews.finishQuestion({
		interviewId: screening.id,
		questionId: question.id,
		status: "done",
		endedAt: 20,
		recap: "Led the refunds rewrite.",
		heard: [],
	});
	await interviews.addNote({
		id: newNoteId(),
		interviewId: screening.id,
		questionId: null,
		text: "Clear and concrete.",
		createdAt: 20,
	});
	await interviews.end({ id: screening.id, reason: "covered", endedAt: 30 });
	const charges = await transactions.readApplicationCharges(applicationId);
	const charge = charges.find(({ stage }) => stage === "screening");
	if (charge === undefined) throw new Error("the screening interview should be charged");
	await transactions.settle(charge.id);
	return { screening, charge };
}

describe("Dev.rewindPostScreeningInterviewInvitation", () => {
	it("invites the candidate to the same interview again, its plan kept and all since wiped", async () => {
		const applied = await application();
		const { screening, charge } = await heldToTheEnd(applied);
		const now = 1_000_000;

		await dev.rewindPostScreeningInterviewInvitation({
			applicationId: applied.applicationId,
			now,
		});

		// As long an invitation as the first: a week, from now.
		expect(await interviews.get(screening.id)).toMatchObject({
			status: "invited",
			plan: screening.plan,
			invitedAt: now,
			expiresAt: now + WEEK_MS,
			openedAt: null,
			joinedAt: null,
			rejoinedAt: null,
			startedAt: null,
			leftAt: null,
			endedAt: null,
			endReason: null,
		});
		expect(await interviews.readSessions(screening.id)).toEqual([]);
		const questions = (await interviews.readSections(screening.id)).flatMap(
			({ questions }) => questions,
		);
		expect(questions).toEqual([
			expect.objectContaining({
				status: "pending",
				startedAt: null,
				endedAt: null,
				recap: null,
				heard: null,
			}),
		]);
		expect(await interviews.readNotes(screening.id)).toEqual([]);
		expect(
			await interviews.readByKind({ applicationId: applied.applicationId, kind: "technical" }),
		).toBeNull();
		// Analysis's request and the plan's stay; the call's, the assessment's go.
		expect(await rowsOf(applied.applicationId)).toEqual({
			linkedin: 1,
			analyses: 1,
			interviews: 1,
			questions: 1,
			submissions: 0,
			evaluations: 0,
			usage: 2,
			transactions: 2,
		});
		const kept = await usage.ofApplication(applied.applicationId);
		expect(kept.map(({ task }) => task).sort()).toEqual(["cv", "interview-plan"]);
		// The interview's charge is held again: analysis's 800 piastres spent, its own held.
		const charges = await transactions.readApplicationCharges(applied.applicationId);
		expect(charges.find(({ id }) => id === charge.id)).toMatchObject({
			status: "pending",
			resolvedAt: null,
		});
		expect(await transactions.readBalance(applied.orgId)).toMatchObject({
			balance: GRANT - PRICE_BY_STAGE.analysis.units,
			held: PRICE_BY_STAGE.screening.units,
		});
	});

	it("refuses an application with no screening interview, and an id no uuid", async () => {
		const { applicationId } = await application();

		await expect(
			dev.rewindPostScreeningInterviewInvitation({ applicationId, now: 1 }),
		).rejects.toThrow("No screening interview to reopen");
		await expect(
			dev.rewindPostScreeningInterviewInvitation({
				applicationId: MALFORMED_APPLICATION,
				now: 1,
			}),
		).rejects.toThrow();
	});
});

describe("Dev.rewindPreScreeningEvaluation", () => {
	/**
	 * A screening interview held to the end and evaluated, as heldToTheEnd leaves it, with what its
	 * evaluation wrote: the report, the screening score, and Clef's cost.
	 */
	async function evaluated(applied: Applied) {
		const held = await heldToTheEnd(applied);
		const { applicationId } = applied;
		await interviews.saveEvaluation({
			interviewId: held.screening.id,
			version: 1,
			report: {
				skipped: null,
				summary: {
					reason: "covered",
					must: { done: 1, total: 1 },
					talkedMs: 20,
					transcripts: { read: 1, lost: 0 },
				},
				answers: { experience: { concrete: 1 } },
				prompt: INTERVIEWS.screening.prompts.evaluation.prompt(applicationId),
			},
			createdAt: 31,
		});
		await scores.save({
			applicationId,
			stage: "screening",
			version: 1,
			score: points(70).units,
			confidence: fraction(1).units,
			parts: [],
			flags: [],
			createdAt: 31,
		});
		const [plan] = (await usage.ofApplication(applicationId)).filter(
			({ task }) => task === "interview-plan",
		);
		if (plan === undefined) throw new Error("the interview's plan should have its cost");
		await usage.record([
			{ ...plan, id: newUsageId(), task: "screening-evaluation", createdAt: 31 },
		]);
		return held;
	}

	it("keeps the ended interview and its call, and deletes its evaluation and every stage after", async () => {
		const applied = await application();
		const { applicationId } = applied;
		const { screening, charge } = await evaluated(applied);

		await dev.rewindPreScreeningEvaluation(applicationId);

		expect(await interviews.get(screening.id)).toMatchObject({
			status: "completed",
			endReason: "covered",
			endedAt: 30,
		});
		expect(await interviews.readSessions(screening.id)).toHaveLength(1);
		expect(await interviews.readNotes(screening.id)).toHaveLength(1);
		expect(await interviews.readEvaluation(screening.id)).toBeNull();
		expect(await interviews.readByKind({ applicationId, kind: "technical" })).toBeNull();
		expect(await scores.get(applicationId, "screening")).toBeNull();
		expect(await scores.get(applicationId, "assessment")).toBeNull();
		expect(await rowsOf(applicationId)).toMatchObject({ submissions: 0, evaluations: 0 });

		/** Analysis's, the plan's and the call's costs stay; the evaluation's and the later stages' go. */
		const tasks = new Set((await usage.ofApplication(applicationId)).map(({ task }) => task));
		expect(tasks).toEqual(new Set(["cv", "interview-plan", "screening-interview"]));

		/** The interview's charge is held again, so a fresh run evaluates it. */
		const charges = await transactions.readApplicationCharges(applicationId);
		expect(charges.find(({ id }) => id === charge.id)).toMatchObject({
			status: "pending",
			resolvedAt: null,
		});
		expect(charges.map(({ stage }) => stage).sort()).toEqual(["analysis", "screening"]);
	});

	it("refuses a screening interview that has not ended, none at all, and an id no uuid", async () => {
		const invited = await application();
		await granted(invited);
		await worked(invited);
		const { applicationId } = await application();

		await expect(dev.rewindPreScreeningEvaluation(invited.applicationId)).rejects.toThrow(
			"No screening interview has ended",
		);
		await expect(dev.rewindPreScreeningEvaluation(applicationId)).rejects.toThrow(
			"No screening interview has ended",
		);
		await expect(dev.rewindPreScreeningEvaluation(MALFORMED_APPLICATION)).rejects.toThrow();
	});
});

describe("Dev.reopenTechnicalInterview", () => {
	/**
	 * A technical interview held to the end: its plan's cost and its call's, its one question asked
	 * and answered, a note, a session, the candidate's code, a solution, an evaluation with its cost
	 * and a score, the interview ended and its charge settled. Gives the interview and its charge.
	 */
	async function heldTechnical(applied: Applied) {
		const { applicationId } = applied;
		await granted(applied);
		await worked(applied);
		await transactions.hold({ id: newTransactionId(), applicationId, stage: "technical" });
		const id = newInterviewId();
		await interviews.invite({
			id,
			applicationId,
			kind: "technical",
			plan: `interviews/${applicationId}/${id}/plan.json`,
			invitedAt: 2,
			expiresAt: 2 + WEEK_MS,
			sections: [
				{
					id: newSectionId(),
					name: "decisions",
					position: 0,
					questions: [
						{
							id: newInterviewQuestionId(),
							position: 0,
							question: "Why a lease rather than a lock?",
							priority: "must",
							minutes: 4,
							followUps: [],
							listenFor: [],
							code: null,
							truth: null,
						},
					],
				},
			],
		});
		const [section] = await interviews.readSections(id);
		const [question] = section?.questions ?? [];
		if (question === undefined) throw new Error("the interview should have a question");
		await recordSpending({
			applied,
			task: "interview-plan",
			prompt: INTERVIEWS.technical.prompts.plan.prompt(applicationId),
		});
		await recordSpending({ applied, task: "technical-interview", prompt: "calls/1.txt" });
		await interviews.join({ id, now: 10 });
		await interviews.saveSession({
			roomSid: `RM_${id}`,
			interviewId: id,
			openedAt: 10,
			seenAt: 30,
			closeReason: "user-initiated",
		});
		await interviews.startQuestion({ interviewId: id, questionId: question.id, startedAt: 10 });
		await interviews.finishQuestion({
			interviewId: id,
			questionId: question.id,
			status: "done",
			endedAt: 20,
			recap: "Leases survive a dead worker.",
			heard: [],
		});
		await interviews.addNote({
			id: newNoteId(),
			interviewId: id,
			questionId: null,
			text: "Knew the trade-off.",
			createdAt: 20,
		});
		await interviews.saveCode({ interviewId: id, language: "python", code: "a = 1", savedAt: 25 });
		await interviews.saveSolution({
			interviewId: id,
			approach: "naive",
			language: "python",
			code: "a = 1",
			time: "O(1)",
			space: "O(1)",
			status: "working",
			notes: null,
			savedAt: 25,
		});
		await interviews.end({ id, reason: "covered", endedAt: 30 });
		await interviews.saveEvaluation({
			interviewId: id,
			version: 1,
			report: {
				skipped: null,
				summary: {
					reason: "covered",
					must: { done: 1, total: 1 },
					handover: true,
					approaches: ["naive"],
					talkedMs: 20,
					transcripts: { read: 1, lost: 0 },
				},
				answers: { deliberateness: { deliberate: 1 } },
				prompts: {
					review: INTERVIEWS.technical.prompts.evaluation.review.prompt(applicationId),
					coding: null,
				},
			},
			createdAt: 30,
		});
		await recordSpending({
			applied,
			task: "technical-evaluation",
			prompt: INTERVIEWS.technical.prompts.evaluation.review.prompt(applicationId),
		});
		await scores.save({
			applicationId,
			stage: "technical",
			version: 1,
			score: points(80).units,
			confidence: fraction(1).units,
			parts: [],
			flags: [],
			createdAt: 30,
		});
		const charges = await transactions.readApplicationCharges(applicationId);
		const charge = charges.find(({ stage }) => stage === "technical");
		if (charge === undefined) throw new Error("the technical interview should be charged");
		await transactions.settle(charge.id);
		return { id, charge };
	}

	it("invites the candidate to the same interview again, its plan kept and all its calls wrote wiped", async () => {
		const applied = await application();
		const { id, charge } = await heldTechnical(applied);
		const now = 1_000_000;

		await dev.reopenTechnicalInterview({ applicationId: applied.applicationId, now });

		// As long an invitation as the first: a week, from now.
		expect(await interviews.get(id)).toMatchObject({
			status: "invited",
			invitedAt: now,
			expiresAt: now + WEEK_MS,
			openedAt: null,
			joinedAt: null,
			startedAt: null,
			endedAt: null,
			endReason: null,
		});
		const questions = (await interviews.readSections(id)).flatMap(({ questions }) => questions);
		expect(questions).toEqual([
			expect.objectContaining({
				status: "pending",
				startedAt: null,
				endedAt: null,
				recap: null,
				heard: null,
			}),
		]);
		expect(await interviews.readNotes(id)).toEqual([]);
		expect(await interviews.readSessions(id)).toEqual([]);
		expect(await interviews.readCode(id)).toBeNull();
		expect(await interviews.readSolutions(id)).toEqual([]);
		expect(await interviews.readEvaluation(id)).toBeNull();
		expect(await scores.get(applied.applicationId, "technical")).toBeNull();
		// The plan's request stays; the call's and the evaluation's go.
		const kept = await usage.ofApplication(applied.applicationId);
		expect(kept.map(({ task }) => task)).toContain("interview-plan");
		expect(kept.map(({ task }) => task)).not.toContain("technical-interview");
		expect(kept.map(({ task }) => task)).not.toContain("technical-evaluation");
		const charges = await transactions.readApplicationCharges(applied.applicationId);
		expect(charges.find(({ id: each }) => each === charge.id)).toMatchObject({
			status: "pending",
			resolvedAt: null,
		});
	});

	it("refuses an application with no technical interview, and an id no uuid", async () => {
		const { applicationId } = await application();

		await expect(dev.reopenTechnicalInterview({ applicationId, now: 1 })).rejects.toThrow(
			"No technical interview to reopen",
		);
		await expect(
			dev.reopenTechnicalInterview({ applicationId: MALFORMED_APPLICATION, now: 1 }),
		).rejects.toThrow();
	});

	it.each<[string, (applicationId: ApplicationId) => Promise<void>]>([
		["reopening it", (applicationId) => dev.reopenTechnicalInterview({ applicationId, now: 1 })],
		[
			"going back to its coding question",
			(applicationId) => dev.rewindPreCodingQuestion({ applicationId, now: 1 }),
		],
		[
			"going back to before its evaluation",
			(applicationId) => dev.rewindPreTechnicalEvaluation(applicationId),
		],
	])("deletes only its summary, %s", async (_, rewind) => {
		const applied = await application();
		await heldTechnical(applied);
		await summarize(applied.applicationId);

		await rewind(applied.applicationId);

		expect(await readSummarized(applied.applicationId)).toEqual(ALL_BUT_TECHNICAL);
	});

	describe("Dev.rewindPreCodingQuestion", () => {
		it("keeps the review as held, wipes the coding question, and reopens the interview", async () => {
			const applied = await application();
			const { applicationId } = applied;
			const { id, charge } = await heldTechnical(applied);
			const now = 1_000_000;

			await dev.rewindPreCodingQuestion({ applicationId, now });

			/** Open again, for a week from now, started as it was. */
			expect(await interviews.get(id)).toMatchObject({
				status: "invited",
				expiresAt: now + WEEK_MS,
				startedAt: 10,
				leftAt: null,
				endedAt: null,
				endReason: null,
			});
			/** The review's question finished at 20: the session is cut there, its note kept. */
			const questions = (await interviews.readSections(id)).flatMap(({ questions }) => questions);
			expect(questions).toEqual([expect.objectContaining({ status: "done", endedAt: 20 })]);
			expect(await interviews.readSessions(id)).toEqual([
				expect.objectContaining({ openedAt: 10, seenAt: 20 }),
			]);
			expect(await interviews.readNotes(id)).toHaveLength(1);
			/** What the coding question wrote, at 25 and after, is gone. */
			expect(await interviews.readCode(id)).toBeNull();
			expect(await interviews.readSolutions(id)).toEqual([]);
			expect(await interviews.readEvaluation(id)).toBeNull();
			expect(await scores.get(applicationId, "technical")).toBeNull();
			/** The review's call request, at 1, stays; the evaluation's goes. */
			const tasks = (await usage.ofApplication(applicationId)).map(({ task }) => task);
			expect(tasks).toContain("technical-interview");
			expect(tasks).not.toContain("technical-evaluation");
			const charges = await transactions.readApplicationCharges(applicationId);
			expect(charges.find(({ id: chargeId }) => chargeId === charge.id)).toMatchObject({
				status: "pending",
				resolvedAt: null,
			});
		});

		it("refuses a review not ended, no technical interview, and an id no uuid", async () => {
			const applied = await application();
			await heldTechnical(applied);
			const reopened = { applicationId: applied.applicationId, now: 1 };
			await dev.reopenTechnicalInterview(reopened);
			const { applicationId } = await application();

			await expect(dev.rewindPreCodingQuestion(reopened)).rejects.toThrow(
				"The assessment review has not ended",
			);
			await expect(dev.rewindPreCodingQuestion({ applicationId, now: 1 })).rejects.toThrow(
				"No technical interview to go back to",
			);
			await expect(
				dev.rewindPreCodingQuestion({ applicationId: MALFORMED_APPLICATION, now: 1 }),
			).rejects.toThrow();
		});
	});

	describe("Dev.rewindPreTechnicalEvaluation", () => {
		it("keeps the ended interview and its call, and deletes its evaluation, score and cost", async () => {
			const applied = await application();
			const { applicationId } = applied;
			const { id, charge } = await heldTechnical(applied);

			await dev.rewindPreTechnicalEvaluation(applicationId);

			expect(await interviews.get(id)).toMatchObject({
				status: "completed",
				endReason: "covered",
				endedAt: 30,
			});
			expect(await interviews.readSessions(id)).toHaveLength(1);
			expect(await interviews.readSolutions(id)).toHaveLength(1);
			expect(await interviews.readEvaluation(id)).toBeNull();
			expect(await scores.get(applicationId, "technical")).toBeNull();
			/** The plan's and the call's costs stay; the evaluation's goes. */
			const tasks = (await usage.ofApplication(applicationId)).map(({ task }) => task);
			expect(tasks).toContain("interview-plan");
			expect(tasks).toContain("technical-interview");
			expect(tasks).not.toContain("technical-evaluation");
			/** Its charge is held again, so a fresh run evaluates it. */
			const charges = await transactions.readApplicationCharges(applicationId);
			expect(charges.find(({ id: chargeId }) => chargeId === charge.id)).toMatchObject({
				status: "pending",
				resolvedAt: null,
			});
		});

		it("refuses a technical interview not ended, none at all, and an id no uuid", async () => {
			const applied = await application();
			await heldTechnical(applied);
			await dev.reopenTechnicalInterview({ applicationId: applied.applicationId, now: 1 });
			const { applicationId } = await application();

			await expect(dev.rewindPreTechnicalEvaluation(applied.applicationId)).rejects.toThrow(
				"No technical interview has ended",
			);
			await expect(dev.rewindPreTechnicalEvaluation(applicationId)).rejects.toThrow(
				"No technical interview has ended",
			);
			await expect(dev.rewindPreTechnicalEvaluation(MALFORMED_APPLICATION)).rejects.toThrow();
		});
	});
});

describe("Dev.isAnalysisDone", () => {
	it("is analyzed once candidate analysis's charge is settled, not while it is held", async () => {
		const applied = await application();
		await transactions.grant({
			orgId: applied.orgId,
			actorId: newUserId(),
			amount: egp(500).units,
			note: "Test",
		});
		expect(await dev.isAnalysisDone(applied.applicationId)).toBe(false);
		const analysis = await transactions.hold({
			id: newTransactionId(),
			applicationId: applied.applicationId,
			stage: "analysis",
		});
		if (analysis === null) throw new Error("the analysis should be held");
		expect(await dev.isAnalysisDone(applied.applicationId)).toBe(false);

		await transactions.settle(analysis.id);

		expect(await dev.isAnalysisDone(applied.applicationId)).toBe(true);
	});
});

describe("Dev.rewindToAssessment", () => {
	it("deletes what the assessment and the technical interview wrote, keeping screening and the screening interview", async () => {
		const applied = await application();
		await granted(applied);
		await interviewed(applied);
		const before = await transactions.readBalance(applied.orgId);
		await assessed(applied);
		await technical(applied);

		await dev.rewindToAssessment(applied.applicationId);

		expect(await rowsOf(applied.applicationId)).toEqual({
			linkedin: 1,
			analyses: 1,
			interviews: 1,
			questions: 1,
			submissions: 0,
			evaluations: 0,
			usage: 1,
			transactions: 2,
		});
		// The assessment's and the technical interview's charges are gone, so their credit is free
		// again; the earlier ones stay.
		expect(await transactions.readBalance(applied.orgId)).toEqual(before);
	});

	it("leaves another application's assessment as it was", async () => {
		const applied = await application();
		await granted(applied);
		const other = await application(applied.orgId);
		await worked(applied);
		await worked(other);
		const before = await rowsOf(other.applicationId);

		await dev.rewindToAssessment(applied.applicationId);

		expect(await rowsOf(other.applicationId)).toEqual(before);
	});

	it("does nothing for an application never assessed, and refuses an id no uuid", async () => {
		const applied = await application();
		await granted(applied);
		await interviewed(applied);
		const before = await rowsOf(applied.applicationId);

		await dev.rewindToAssessment(applied.applicationId);

		expect(await rowsOf(applied.applicationId)).toEqual(before);
		await expect(dev.rewindToAssessment(MALFORMED_APPLICATION)).rejects.toThrow();
	});
});

describe("Dev.rewindPreTechnicalPlan", () => {
	it("deletes what the technical interview wrote, keeping every stage before it", async () => {
		const applied = await application();
		const { applicationId } = applied;
		await granted(applied);
		await worked(applied);
		const before = await rowsOf(applicationId);
		const balance = await transactions.readBalance(applied.orgId);
		await technical(applied);
		const invited = await interviews.readByKind({ applicationId, kind: "technical" });
		if (invited === null) throw new Error("the technical interview should be saved");
		await recordSpending({
			applied,
			task: "interview-plan",
			prompt: INTERVIEWS.technical.prompts.plan.prompt(applicationId),
		});
		await recordSpending({ applied, task: "technical-interview", prompt: "calls/1.txt" });

		await dev.rewindPreTechnicalPlan(applicationId);

		expect(await interviews.readByKind({ applicationId, kind: "technical" })).toBeNull();
		expect(await rowsOf(applicationId)).toEqual(before);
		expect(await transactions.readBalance(applied.orgId)).toEqual(balance);
	});

	it("does nothing for an application never invited to it, and refuses an id no uuid", async () => {
		const applied = await application();
		await granted(applied);
		await worked(applied);
		const before = await rowsOf(applied.applicationId);

		await dev.rewindPreTechnicalPlan(applied.applicationId);

		expect(await rowsOf(applied.applicationId)).toEqual(before);
		await expect(dev.rewindPreTechnicalPlan(MALFORMED_APPLICATION)).rejects.toThrow();
	});

	it("leaves another application's technical interview as it was", async () => {
		const applied = await application();
		await granted(applied);
		const other = await application(applied.orgId);
		await technical(applied);
		await technical(other);
		const before = await rowsOf(other.applicationId);

		await dev.rewindPreTechnicalPlan(applied.applicationId);

		expect(await rowsOf(other.applicationId)).toEqual(before);
	});
});
