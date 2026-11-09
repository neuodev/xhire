import { session, shownJob } from "@test/agent/fixtures";
import { graded, memoryDb } from "@test/db";
import { CursorError, models } from "@xhire/db/node";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { chooseAssessment, editAssessment, findAssessments } from "@/agent/tools/assessments";
import type { FieldEdit } from "@/agent/tools/edits";
import { createJob, getJob, updateJob } from "@/agent/tools/jobs";

beforeAll(() => {
	memoryDb();
});

/** A recruiter's new draft, made through create-job as the agent makes one. */
async function draft() {
	const context = { session: session(), id: crypto.randomUUID() };
	const { output } = await createJob.run(context, {});
	return { context, jobId: output.jobId };
}

describe("find-assessments", () => {
	it("suggests what fits the draft, and finds those holding every word of a query", async () => {
		const { context, jobId } = await draft();
		const id = await graded();
		const find = async (query?: string) =>
			(await findAssessments.run(context, { jobId, query })).output;

		expect(await find()).toEqual({ assessments: [], next: null });
		await updateJob.run(context, { jobId, role: "Senior Backend Engineer", seniority: "senior" });
		const suggested = await find();
		const matched = await find("rate LIMITER");

		expect(suggested.assessments).not.toEqual([]);
		expect(suggested.assessments.every((entry) => entry.category === "backend")).toBe(true);
		expect(matched.assessments).toContainEqual(
			expect.objectContaining({ id, title: "API rate limiter", company: false }),
		);
		expect(await find("rate wallet")).toEqual({ assessments: [], next: null });
	});

	it("pages a search on, and refuses a cursor that is not its list's", async () => {
		const { context, jobId } = await draft();
		await Promise.all(Array.from({ length: 12 }, () => graded()));
		const find = async (after?: string) =>
			(await findAssessments.run(context, { jobId, query: "rate limiter", after })).output;

		const first = await find();
		if (first.next === null) throw new Error("12 matches or more should take two pages");
		const second = await find(first.next);

		expect(first.assessments).toHaveLength(10);
		expect(second.assessments.map(({ id }) => id)).not.toContain(first.assessments.at(0)?.id);
		await expect(find(btoa(JSON.stringify({ id: "elsewhere" })))).rejects.toThrow(CursorError);
	});
});

describe("choose-assessment", () => {
	it("makes the assessment the draft's, telling the model only that it did", async () => {
		const { context, jobId } = await draft();
		const id = await graded();

		const chosen = await chooseAssessment.run(context, { jobId, assessmentId: id });
		const { assessment } = (await getJob.run(context, { jobId })).output;

		expect(chosen.output).toEqual({ ok: true });
		expect(shownJob(chosen).id).toBe(jobId);
		expect(assessment).toMatchObject({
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

		await editAssessment.run(context, {
			jobId,
			title: "Rate limiter",
			rubric: ["Returns 429", "Refills each second"],
		});
		const { assessment } = (await getJob.run(context, { jobId })).output;

		expect(assessment).toMatchObject({
			title: "Rate limiter",
			company: true,
			rubric: ["Returns 429", "Refills each second"],
		});
		expect(assessment?.id).not.toBe(ours);
		expect(await models.assessments.readOrgAssessment(context.session.orgId, ours)).toMatchObject({
			title: "API rate limiter",
		});
	});

	it("refuses a draft with no assessment", async () => {
		const { context, jobId } = await draft();

		await expect(editAssessment.run(context, { jobId, title: "Ours" })).rejects.toThrow(
			"choose one first",
		);
		await expect(
			editAssessment.run(context, {
				jobId,
				edits: [{ field: "instructions", old: "10", new: "20" }],
			}),
		).rejects.toThrow("choose one first");
	});

	it("edits the brief by exact text, telling the model only that it did", async () => {
		const { context, jobId } = await chosen();

		const reply = await editAssessment.run(context, {
			jobId,
			edits: [
				{ field: "instructions", old: "10 requests", new: "20 requests" },
				{ field: "instructions", old: "## Context\n\n", new: "" },
			],
		});
		const { assessment } = (await getJob.run(context, { jobId })).output;

		expect(reply.output).toEqual({ ok: true });
		expect(assessment).toMatchObject({
			instructions: "Limit each client to 20 requests a second.",
		});
	});

	it("edits the title, every occurrence with all, and shows the page what changed", async () => {
		const { context, jobId } = await chosen();

		const { display } = await editAssessment.run(context, {
			jobId,
			edits: [
				{ field: "title", old: "API rate", new: "Rate" },
				{ field: "instructions", old: "c", new: "C", all: true },
			],
		});

		expect(z.looseObject({ changes: z.unknown() }).parse(display).changes).toMatchObject({
			title: [
				[
					{ kind: "removed", text: "API rate limiter" },
					{ kind: "added", text: "Rate limiter" },
				],
			],
			instructions: [
				[
					{ kind: "same", text: "## Context" },
					{ kind: "same", text: "" },
					{ kind: "removed", text: "Limit each client to 10 requests a second." },
					{ kind: "added", text: "Limit eaCh Client to 10 requests a seCond." },
				],
			],
		});
	});

	it("saves none of the edits when one does not apply", async () => {
		const { context, jobId, id } = await chosen();
		const edit = (edits: FieldEdit<"title" | "instructions">[]) =>
			editAssessment.run(context, { jobId, edits });

		await expect(
			edit([
				{ field: "instructions", old: "10", new: "20" },
				{ field: "instructions", old: "a minute", new: "an hour" },
			]),
		).rejects.toThrow("Edit 2's old text is not in the brief");
		await expect(edit([{ field: "instructions", old: "e", new: "E" }])).rejects.toThrow(
			"more than once",
		);
		await expect(
			edit([
				{
					field: "instructions",
					old: "## Context\n\nLimit each client to 10 requests a second.",
					new: "",
				},
			]),
		).rejects.toThrow("leave the brief empty");

		expect(await models.jobs.readOrgJob(context.session.orgId, jobId)).toMatchObject({
			assessmentId: id,
		});
		expect(await models.assessments.readOrgAssessment(context.session.orgId, id)).toMatchObject({
			instructions: "## Context\n\nLimit each client to 10 requests a second.",
		});
	});

	it("refuses the brief sent both whole and as edits", async () => {
		const { context, jobId } = await chosen();

		await expect(
			editAssessment.run(context, {
				jobId,
				instructions: "A new brief.",
				edits: [{ field: "instructions", old: "10", new: "20" }],
			}),
		).rejects.toThrow("not both");
	});
});

/** A recruiter's draft that has chosen one of ours, and that assessment's id. */
async function chosen() {
	const { context, jobId } = await draft();
	const id = await graded();
	await chooseAssessment.run(context, { jobId, assessmentId: id });
	return { context, jobId, id };
}
