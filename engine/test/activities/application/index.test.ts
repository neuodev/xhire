import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import { UserIdSchema } from "@xhire/common";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { loadApplication, readApplicationDbState } from "@/activities/application";

beforeAll(() => {
	memoryDb();
});

describe("loadApplication", () => {
	it("reads the job applied to and what the candidate gave us", async () => {
		const applicationId = await application({ linkedin: "sara-ahmed", github: "sara" });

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
			linkedin: "sara-ahmed",
			github: "sara",
			experienceYears: 5,
			cv: expect.stringMatching(/^cvs\/user_\w+\/cv\.pdf$/),
		});
	});

	it("reads a candidate with no LinkedIn as null", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await loadApplication(applicationId)).toMatchObject({ linkedin: null });
	});

	it("fails without retry for an application that does not exist", async () => {
		const error = await loadApplication(crypto.randomUUID()).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "ApplicationNotFound" });
	});
});

/** Credit enough for every stage, for the application's organisation. */
const CREDIT_PIASTRES = 1_000_000;

/** A week from the epoch, in ms: any moment after the invitation. */
const EXPIRES_AT = 604_800_000;

/** Invites the candidate to an interview of this kind, whose plan has no sections. */
async function inviteTo(applicationId: string, kind: "screening" | "technical"): Promise<string> {
	const id = crypto.randomUUID();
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

describe("readApplicationDbState", () => {
	it("reads an application the candidate has only just applied with as nothing done", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await readApplicationDbState(applicationId)).toEqual({
			charges: [],
			screening: null,
			technical: null,
			submission: null,
			evaluated: false,
		});
	});

	it("reads its charges, oldest first and cancelled ones too, its interviews and its assessment", async () => {
		const applicationId = await application({ linkedin: null });
		const { orgId } = await loadApplication(applicationId);
		await models.transactions.grant({
			orgId,
			actorId: UserIdSchema.parse("user_2Zadmin"),
			amount: CREDIT_PIASTRES,
			note: "Pilot",
		});
		const analysis = await models.transactions.hold({
			id: crypto.randomUUID(),
			applicationId,
			stage: "candidate-analysis",
		});
		if (analysis === null) throw new Error("the stage should be held");
		await models.transactions.cancel(analysis.id);
		const screening = await inviteTo(applicationId, "screening");
		const technical = await inviteTo(applicationId, "technical");
		await models.interviews.end({ id: screening, reason: "covered", endedAt: 2 });
		await models.interviews.expire({ id: technical, endedAt: 2 });
		await models.assessments.submissions.assign({ applicationId, assignedAt: 3 });

		expect(await readApplicationDbState(applicationId)).toEqual({
			charges: [{ id: analysis.id, stage: "candidate-analysis", status: "cancelled" }],
			// Only what a run needs of an interview goes into its history: no plan, no times.
			screening: { status: "completed", id: screening, endReason: "covered" },
			technical: { status: "expired", id: technical },
			submission: expect.objectContaining({ assignedAt: 3, openedAt: null }),
			evaluated: false,
		});
	});

	it("reads an invitation with when it runs out", async () => {
		const applicationId = await application({ linkedin: null });
		const id = await inviteTo(applicationId, "screening");

		expect(await readApplicationDbState(applicationId)).toMatchObject({
			screening: { status: "invited", id, expiresAt: EXPIRES_AT },
		});
	});

	it("fails without retry for an application that does not exist", async () => {
		const error = await readApplicationDbState(crypto.randomUUID()).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "ApplicationNotFound" });
	});
});
