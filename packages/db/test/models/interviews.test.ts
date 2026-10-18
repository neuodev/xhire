import { application } from "@test/seed";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Interviews } from "@/models/interviews";
import type { NewInterview } from "@/schemas/interviews";

const interviews = new Interviews();

/** An hour, and a week, in ms. */
const HOUR_MS = 3_600_000;
const WEEK_MS = 7 * 24 * HOUR_MS;

/** A question the plan asks, pending. */
function question(position: number, text: string, priority: "must" | "if-time" = "must") {
	return { id: crypto.randomUUID(), position, question: text, priority, minutes: 3 };
}

/**
 * The screening interview the engine invites the candidate of `applicationId` to: two
 * sections, the walkthrough with one question, culture fit with two.
 */
function invitation(applicationId: string): NewInterview {
	return {
		id: crypto.randomUUID(),
		applicationId,
		kind: "screening",
		plan: `interviews/${applicationId}/plan.json`,
		invitedAt: 1,
		expiresAt: 1 + WEEK_MS,
		sections: [
			{
				id: crypto.randomUUID(),
				name: "resume-walkthrough",
				position: 0,
				questions: [question(0, "Walk me through your work on refunds at Paymob.")],
			},
			{
				id: crypto.randomUUID(),
				name: "culture-fit",
				position: 1,
				questions: [
					question(0, "How do you handle feedback on your code?"),
					question(1, "Which working environment do you do your best work in?", "if-time"),
				],
			},
		],
	};
}

describe("Interviews", () => {
	it("invites the candidate, once however many times it is asked", async () => {
		const { applicationId } = await application();
		const { sections, ...interview } = invitation(applicationId);

		await interviews.invite({ ...interview, sections });
		await interviews.invite({ ...interview, sections, plan: "interviews/other.json" });

		expect(await interviews.get(interview.id)).toEqual({
			...interview,
			status: "invited",
			startedAt: null,
			endedAt: null,
			endReason: null,
		});
		expect(await interviews.sections(interview.id)).toHaveLength(2);
	});

	it("writes the plan's sections and their questions, in order, every question pending", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);

		await interviews.invite(interview);

		const pending = { status: "pending", startedAt: null, endedAt: null };
		expect(await interviews.sections(interview.id)).toEqual(
			interview.sections.map(({ questions, ...section }) => ({
				...section,
				interviewId: interview.id,
				questions: questions.map((asked) => ({ ...asked, sectionId: section.id, ...pending })),
			})),
		);
	});

	it("invites to one interview of each kind per application, writing nothing of a second", async () => {
		const { applicationId } = await application();
		await interviews.invite(invitation(applicationId));
		const second = invitation(applicationId);

		await expect(interviews.invite(second)).rejects.toThrow();

		expect(await interviews.sections(second.id)).toEqual([]);
		await interviews.invite({ ...invitation(applicationId), kind: "technical" });
	});

	it("invites to an interview with no sections yet", async () => {
		const { applicationId } = await application();
		const interview = { ...invitation(applicationId), sections: [] };

		await interviews.invite(interview);

		expect(await interviews.get(interview.id)).toMatchObject({ status: "invited" });
		expect(await interviews.sections(interview.id)).toEqual([]);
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

	it("starts an invited interview at the candidate's first join, and keeps that moment", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);

		await interviews.start({ id: interview.id, startedAt: HOUR_MS });
		await interviews.start({ id: interview.id, startedAt: 2 * HOUR_MS });

		expect(await interviews.get(interview.id)).toMatchObject({ startedAt: HOUR_MS });

		const other = await application();
		const expired = invitation(other.applicationId);
		await interviews.invite(expired);
		await interviews.expire({ id: expired.id, endedAt: WEEK_MS });
		await interviews.start({ id: expired.id, startedAt: WEEK_MS });
		expect(await interviews.get(expired.id)).toMatchObject({ startedAt: null });
	});

	it("finds the application's interview of a kind, or none before the invitation", async () => {
		const { applicationId } = await application();

		expect(await interviews.ofApplication({ applicationId, kind: "screening" })).toBeNull();

		const interview = invitation(applicationId);
		await interviews.invite(interview);
		expect(await interviews.ofApplication({ applicationId, kind: "screening" })).toMatchObject({
			id: interview.id,
			status: "invited",
		});
		expect(await interviews.ofApplication({ applicationId, kind: "technical" })).toBeNull();
	});

	it("finds no interview by an id it does not hold", async () => {
		expect(await interviews.get(crypto.randomUUID())).toBeNull();
	});

	it("goes with its application, its sections and questions with it", async () => {
		const { applicationId } = await application();
		const interview = invitation(applicationId);
		await interviews.invite(interview);
		const sectionIds = interview.sections.map(({ id }) => id);

		await db.deleteFrom("applications").where("id", "=", applicationId).execute();

		expect(await interviews.get(interview.id)).toBeNull();
		expect(await interviews.sections(interview.id)).toEqual([]);
		const questions = await db
			.selectFrom("interviewQuestions")
			.select("id")
			.where("sectionId", "in", sectionIds)
			.execute();
		expect(questions).toEqual([]);
	});
});
