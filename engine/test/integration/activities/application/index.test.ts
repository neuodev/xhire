import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import {
	type ApplicationId,
	ApplicationIdSchema,
	egp,
	fraction,
	type InterviewId,
	newApplicationId,
	newInterviewId,
	newTransactionId,
	points,
	UserIdSchema,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { loadApplication, readApplicationDbState, saveProgress } from "@/activities/application";

beforeAll(() => {
	memoryDb();
});

describe("loadApplication", () => {
	it("reads the job applied to and what the candidate gave us", async () => {
		const applicationId = await application({ linkedin: "galal-ahmed", github: "galal" });

		expect(await loadApplication(applicationId)).toEqual({
			applicationId,
			orgId: expect.stringMatching(/^org_/),
			jobId: expect.any(String),
			brief: {
				role: "Senior Backend Engineer",
				description: "Build our payments platform.",
				seniority: "senior",
				skills: ["React"],
			},
			linkedinUsername: "galal-ahmed",
			githubUsername: "galal",
			experienceYears: 5,
			cvKey: expect.stringMatching(/^cvs\/user_\w+\/cv\.pdf$/),
		});
	});

	it("reads a candidate with no LinkedIn as null", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await loadApplication(applicationId)).toMatchObject({ linkedinUsername: null });
	});

	it("fails without retry for an application that does not exist", async () => {
		const unknown = newApplicationId();
		const error = await loadApplication(unknown).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "ApplicationNotFound" });
	});
});

/** Credit enough for every stage, for the application's organisation. */
const CREDIT = egp(10_000).units;

/** A week from the epoch, in ms: any moment after the invitation. */
const EXPIRES_AT = 604_800_000;

/** Invites the candidate to an interview of this kind, whose plan has no sections. */
async function inviteTo(
	applicationId: ApplicationId,
	kind: "screening" | "technical",
): Promise<InterviewId> {
	const id = newInterviewId();
	await models.interviews.invite({
		id,
		applicationId,
		kind,
		plan: `interviews/${applicationId}/${id}/plan.json`,
		invitedAt: 1,
		expiresAt: EXPIRES_AT,
		sections: [],
	});
	return id;
}

describe("saveProgress", () => {
	it("saves where the application stands", async () => {
		const applicationId = ApplicationIdSchema.parse(await application({ linkedin: null }));

		await saveProgress(applicationId, { stage: "analysis", state: "analyzed" });

		expect(await models.applications.byId(applicationId)).toMatchObject({
			stage: "analysis",
			state: "analyzed",
		});
	});
});

describe("readApplicationDbState", () => {
	it("reads an application the candidate has only just applied with as nothing done", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await readApplicationDbState(ApplicationIdSchema.parse(applicationId))).toEqual({
			applicationId,
			jobId: expect.any(String),
			charges: [],
			screening: null,
			technical: null,
			submission: null,
			assessmentEvaluated: false,
			screeningEvaluated: false,
			technicalEvaluated: false,
			flagged: false,
		});
	});

	it("says the screening interview was evaluated once a report that was not skipped is kept", async () => {
		const applicationId = await application({ linkedin: null });
		const interviewId = await inviteTo(applicationId, "screening");
		const summary = {
			reason: "covered",
			must: { done: 1, total: 1 },
			talkedMs: 1,
			transcripts: { read: 1, lost: 0 },
		} as const;
		const evaluation = { interviewId, version: 1, createdAt: 2 };

		await models.interviews.saveEvaluation({
			...evaluation,
			report: { skipped: "no-question-done", summary, answers: {}, prompt: null },
		});
		expect(await readApplicationDbState(applicationId)).toMatchObject({
			screeningEvaluated: false,
		});

		await models.interviews.saveEvaluation({
			...evaluation,
			report: {
				skipped: null,
				summary,
				answers: { experience: { concrete: 1 } },
				prompt: "prompts/evaluation.txt",
			},
		});
		expect(await readApplicationDbState(applicationId)).toMatchObject({ screeningEvaluated: true });
	});

	it("says it is flagged once candidate analysis's score raised a flag, and no other score does", async () => {
		const applicationId = await application({ linkedin: null });
		const score = {
			applicationId,
			version: 1,
			score: points.zero.units,
			confidence: fraction.zero.units,
			parts: [],
			createdAt: 1,
		};
		await models.scores.save({ ...score, stage: "analysis", flags: [] });
		expect(await readApplicationDbState(applicationId)).toMatchObject({ flagged: false });

		await models.scores.save({ ...score, stage: "assessment", flags: ["empty-github"] });
		expect(await readApplicationDbState(applicationId)).toMatchObject({ flagged: false });

		await models.scores.save({ ...score, stage: "analysis", flags: ["empty-github"] });
		expect(await readApplicationDbState(applicationId)).toMatchObject({ flagged: true });
	});

	it("reads its charges, oldest first and cancelled ones too, its interviews and its assessment", async () => {
		const applicationId = await application({ linkedin: null });
		const { orgId } = await loadApplication(applicationId);
		await models.transactions.grant({
			orgId,
			actorId: UserIdSchema.parse("user_2Zadmin"),
			amount: CREDIT,
			note: "Pilot",
		});
		const analysis = await models.transactions.hold({
			id: newTransactionId(),
			applicationId,
			stage: "analysis",
		});
		if (analysis === null) throw new Error("the stage should be held");
		await models.transactions.cancel(analysis.id);
		const screening = await inviteTo(applicationId, "screening");
		const technical = await inviteTo(applicationId, "technical");
		await models.interviews.end({ id: screening, reason: "covered", endedAt: 2 });
		await models.interviews.markDormant({ id: technical, endedAt: EXPIRES_AT });
		await models.assessments.submissions.assign({ applicationId, assignedAt: 3 });

		expect(await readApplicationDbState(ApplicationIdSchema.parse(applicationId))).toEqual({
			applicationId,
			jobId: expect.any(String),
			charges: [{ id: analysis.id, stage: "analysis", status: "cancelled" }],
			// Only what a run needs of an interview goes into its history: no plan, no times.
			screening: { status: "completed", id: screening, endReason: "covered", video: null },
			technical: { status: "dormant", id: technical },
			submission: expect.objectContaining({ assignedAt: 3, openedAt: null }),
			assessmentEvaluated: false,
			screeningEvaluated: false,
			technicalEvaluated: false,
			flagged: false,
		});
	});

	it("reads an invitation with what a look's counts come from", async () => {
		const applicationId = await application({ linkedin: null });
		const id = await inviteTo(applicationId, "screening");

		expect(await readApplicationDbState(ApplicationIdSchema.parse(applicationId))).toMatchObject({
			screening: {
				status: "invited",
				id,
				invitedAt: expect.any(Number),
				startedAt: null,
				leftAt: null,
			},
		});
	});

	it("fails without retry for an application that does not exist", async () => {
		const error = await readApplicationDbState(newApplicationId()).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "ApplicationNotFound" });
	});
});
