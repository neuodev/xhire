import { application } from "@test/seed";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Interviews } from "@/models/interviews";
import type { NewInterview } from "@/schemas/interviews";

const interviews = new Interviews();

/** An hour, and a week, in ms. */
const HOUR_MS = 3_600_000;
const WEEK_MS = 7 * 24 * HOUR_MS;

/** The screening interview the engine invites the candidate of `applicationId` to. */
function invitation(applicationId: string): NewInterview {
	return {
		id: crypto.randomUUID(),
		applicationId,
		kind: "screening",
		plan: `interviews/${applicationId}/plan.json`,
		invitedAt: 1,
		expiresAt: 1 + WEEK_MS,
	};
}

describe("Interviews", () => {
	it("invites the candidate, once however many times it is asked", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);

		await interviews.invite(interview);
		await interviews.invite({ ...interview, plan: "interviews/other.json" });

		expect(await interviews.get(interview.id)).toEqual({
			...interview,
			status: "invited",
			startedAt: null,
			endedAt: null,
			endReason: null,
		});
	});

	it("invites to one interview of each kind per application", async () => {
		const { applicationId } = await application();
		await interviews.invite(invitation(applicationId));

		await expect(interviews.invite(invitation(applicationId))).rejects.toThrow();
		await interviews.invite({ ...invitation(applicationId), kind: "technical" });
	});

	it("ends an invited interview with the agent's reason, once", async () => {
		const { applicationId } = await application();
		const { id } = invitation(applicationId);
		await interviews.invite({ ...invitation(applicationId), id });

		await interviews.end({ id, reason: "covered", endedAt: HOUR_MS });
		await interviews.end({ id, reason: "candidate-left", endedAt: 2 * HOUR_MS });

		expect(await interviews.get(id)).toMatchObject({
			status: "completed",
			endReason: "covered",
			endedAt: HOUR_MS,
		});
	});

	it("expires an invited interview, but never one already completed", async () => {
		const { applicationId } = await application();
		const expiring = invitation(applicationId);
		await interviews.invite(expiring);

		await interviews.expire({ id: expiring.id, endedAt: WEEK_MS });

		expect(await interviews.get(expiring.id)).toMatchObject({
			status: "expired",
			endedAt: WEEK_MS,
			endReason: null,
		});

		const other = await application();
		const completed = invitation(other.applicationId);
		await interviews.invite(completed);
		await interviews.end({ id: completed.id, reason: "covered", endedAt: HOUR_MS });
		await interviews.expire({ id: completed.id, endedAt: WEEK_MS });
		await interviews.end({ id: expiring.id, reason: "covered", endedAt: WEEK_MS });

		expect(await interviews.get(completed.id)).toMatchObject({ status: "completed" });
		expect(await interviews.get(expiring.id)).toMatchObject({ status: "expired" });
	});

	it("finds no interview by an id it does not hold", async () => {
		expect(await interviews.get(crypto.randomUUID())).toBeNull();
	});

	it("goes with its application", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);

		await db.deleteFrom("applications").where("id", "=", applicationId).execute();

		expect(await interviews.get(interview.id)).toBeNull();
	});
});
