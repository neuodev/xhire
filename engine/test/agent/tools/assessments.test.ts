import { session } from "@test/agent/fixtures";
import { graded, memoryDb } from "@test/db";
import { models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";

import { chooseAssessment, editAssessment, findAssessments } from "@/agent/tools/assessments";
import { createJob, updateJob } from "@/agent/tools/jobs";

beforeAll(() => {
	memoryDb();
});

/** A recruiter's new draft, made through create-job as the agent makes one. */
async function draft() {
	const context = { session: session(), id: crypto.randomUUID() };
	const job = await createJob.run(context, {});
	return { context, jobId: job.id };
}

describe("find-assessments", () => {
	it("suggests what fits the draft, and finds those holding every word of a query", async () => {
		const { context, jobId } = await draft();
		const id = await graded();

		expect(await findAssessments.run(context, { jobId })).toEqual([]);
		await updateJob.run(context, { jobId, role: "Senior Backend Engineer", seniority: "senior" });
		const suggested = await findAssessments.run(context, { jobId });
		const found = await findAssessments.run(context, { jobId, query: "rate LIMITER" });

		expect(suggested).not.toEqual([]);
		expect(suggested.every((entry) => entry.category === "backend")).toBe(true);
		expect(found).toContainEqual(
			expect.objectContaining({ id, title: "API rate limiter", company: false }),
		);
		expect(await findAssessments.run(context, { jobId, query: "rate wallet" })).toEqual([]);
	});
});

describe("choose-assessment", () => {
	it("makes the assessment the draft's, read back whole", async () => {
		const { context, jobId } = await draft();
		const id = await graded();

		const chosen = await chooseAssessment.run(context, { jobId, assessmentId: id });

		expect(chosen.job.id).toBe(jobId);
		expect(chosen.assessment).toMatchObject({
			id,
			instructions: expect.stringContaining("10 requests a second"),
			rubric: ["Returns 429 once a client goes over its limit."],
		});
	});

	it("refuses another organisation's assessment, and its job", async () => {
		const { context, jobId } = await draft();
		const stranger = { session: session(), id: crypto.randomUUID() };
		const theirs = await models.assessments.create({
			orgId: stranger.session.orgId,
			createdBy: stranger.session.userId,
			title: "Theirs",
			focus: "Theirs",
		});

		await expect(chooseAssessment.run(context, { jobId, assessmentId: theirs.id })).rejects.toThrow(
			"No such assessment",
		);
		await expect(
			chooseAssessment.run(stranger, { jobId, assessmentId: await graded() }),
		).rejects.toThrow("no longer a draft");
	});
});

describe("edit-assessment", () => {
	it("edits ours as the company's own copy, which the draft then uses", async () => {
		const { context, jobId } = await draft();
		const ours = await graded();
		await chooseAssessment.run(context, { jobId, assessmentId: ours });

		const { assessment } = await editAssessment.run(context, {
			jobId,
			title: "Rate limiter",
			rubric: ["Returns 429", "Refills each second"],
		});

		expect(assessment).toMatchObject({
			title: "Rate limiter",
			company: true,
			rubric: ["Returns 429", "Refills each second"],
		});
		expect(assessment?.id).not.toBe(ours);
		expect(await models.assessments.get(context.session.orgId, ours)).toMatchObject({
			title: "API rate limiter",
		});
	});

	it("refuses a draft with no assessment", async () => {
		const { context, jobId } = await draft();

		await expect(editAssessment.run(context, { jobId, title: "Ours" })).rejects.toThrow(
			"choose one first",
		);
	});
});
