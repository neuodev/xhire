import { session, shownJob } from "@test/agent/fixtures";
import { asked, graded, memoryDb } from "@test/db";
import { models } from "@xhire/db/node";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
	closeJob,
	createJob,
	getJob,
	listJobs,
	publishJob,
	setBudget,
	setLocation,
	setSkills,
	updateJob,
} from "@/agent/tools/jobs";
import { ToolError } from "@/agent/tools/tool";

beforeAll(() => {
	memoryDb();
	vi.stubEnv("APP_URL", "https://xhire.net");
});

afterAll(() => {
	vi.unstubAllEnvs();
});

/** A recruiter's new draft, made through create-job as the agent makes one. */
async function draft(context = { session: session(), id: crypto.randomUUID() }) {
	const { output } = await createJob.run(context, {});
	return { context, jobId: output.jobId };
}

/**
 * The fields a draft needs to be published, its skills and its assessment, for an on-site job in
 * Maadi.
 */
async function complete({ context, jobId }: Awaited<ReturnType<typeof draft>>) {
	await updateJob.run(context, {
		jobId,
		role: "Staff Software Engineer",
		description: "Lead our platform team.",
		seniority: "lead",
		employmentType: "full-time",
		workplace: "on-site",
	});
	await setLocation.run(context, { jobId, place: "Maadi" });
	await setSkills.run(context, { jobId, skills: ["TypeScript", "Go"] });
	const [assessmentId, questionId] = await Promise.all([graded(), asked()]);
	await models.jobs.update(context.session.orgId, jobId, { assessmentId, questionId });
}

describe("create-job", () => {
	it("makes an empty draft, once however often the call is tried, telling the model its id", async () => {
		const context = { session: session(), id: crypto.randomUUID() };

		const reply = await createJob.run(context, {});
		await createJob.run(context, {});
		const job = shownJob(reply);

		expect(reply.output).toEqual({ jobId: context.id });
		expect(job).toMatchObject({ id: context.id, status: "draft", role: null, link: null });
		expect(job.budget).toEqual({
			"candidate-analysis": null,
			"screening-interview": null,
			assessment: null,
			"technical-interview": null,
		});
		const page = await models.jobs.list({ orgId: context.session.orgId, from: null, limit: 10 });
		expect(page.jobs).toHaveLength(1);
	});
});

describe("update-job, set-location, set-skills", () => {
	it("saves a draft's fields, place and skills, and reads them back in both languages", async () => {
		const made = await draft();

		await complete(made);
		const { job } = (await getJob.run(made.context, { jobId: made.jobId })).output;

		expect(job).toMatchObject({
			role: "Staff Software Engineer",
			seniority: "lead",
			workplace: "on-site",
		});
		expect(job.skills.map((skill) => skill.name.en)).toEqual(["TypeScript", "Go"]);
		expect(job.location?.name).toEqual({ ar: "المعادي", en: "Maadi" });
	});

	it("offers the places a name partly matches, saving none, then saves the one picked", async () => {
		const { context, jobId } = await draft();

		const { output: offered } = await setLocation.run(context, { jobId, place: "Nasr" });
		if (!("matches" in offered)) throw new Error("Nasr should match several places");
		const [first] = offered.matches;
		if (first === undefined) throw new Error("a match expected");
		expect((await getJob.run(context, { jobId })).output.job.location).toBeNull();

		const picked = await setLocation.run(context, { jobId, place: "Nasr", locationId: first.id });

		expect(picked.output).toEqual({ ok: true });
		expect((await getJob.run(context, { jobId })).output.job.location?.id).toBe(first.id);
	});

	it("adds a place and a skill it does not know as the organisation's own", async () => {
		const { context, jobId } = await draft();

		await setLocation.run(context, { jobId, place: "Smart Village Building B12" });
		const reply = await setSkills.run(context, { jobId, skills: ["Acme SDK"] });
		const job = shownJob(reply);

		expect(reply.output).toEqual({ ok: true });
		expect(job.location?.name.en).toBe("Smart Village Building B12");
		expect(job.skills.map((skill) => skill.name.en)).toEqual(["Acme SDK"]);
	});

	it("writes the title and description whole, then edits them, showing the page what changed", async () => {
		const { context, jobId } = await draft();

		const written = await updateJob.run(context, {
			jobId,
			role: "Backend Engineer",
			description: "Build our APIs.\n\nFive years of Go.",
		});
		const edited = await updateJob.run(context, {
			jobId,
			edits: [
				{ field: "role", old: "Backend", new: "Senior Backend" },
				{ field: "description", old: "Five", new: "Three" },
			],
		});

		expect(written.display).toMatchObject({
			changes: {
				description: [
					[
						{ kind: "added", text: "Build our APIs." },
						{ kind: "added", text: "" },
						{ kind: "added", text: "Five years of Go." },
					],
				],
			},
		});
		expect(edited.output).toEqual({ ok: true });
		expect(shownJob(edited)).toMatchObject({
			role: "Senior Backend Engineer",
			description: "Build our APIs.\n\nThree years of Go.",
		});
		expect(z.looseObject({ changes: z.unknown() }).parse(edited.display).changes).toMatchObject({
			role: [
				[
					{ kind: "removed", text: "Backend Engineer" },
					{ kind: "added", text: "Senior Backend Engineer" },
				],
			],
			description: [
				[
					{ kind: "same", text: "Build our APIs." },
					{ kind: "same", text: "" },
					{ kind: "removed", text: "Five years of Go." },
					{ kind: "added", text: "Three years of Go." },
				],
			],
		});
	});

	it("saves none of a call's fields when an edit does not apply", async () => {
		const { context, jobId } = await draft();
		await updateJob.run(context, { jobId, role: "Backend Engineer" });

		await expect(
			updateJob.run(context, {
				jobId,
				seniority: "senior",
				edits: [{ field: "role", old: "Frontend", new: "Web" }],
			}),
		).rejects.toThrow("not in the job title");
		await expect(
			updateJob.run(context, {
				jobId,
				edits: [{ field: "description", old: "Go", new: "Rust" }],
			}),
		).rejects.toThrow("has no text yet");

		expect((await getJob.run(context, { jobId })).output.job).toMatchObject({
			role: "Backend Engineer",
			seniority: null,
		});
	});

	it("refuses to change a job that is not a draft, or another organisation's", async () => {
		const made = await draft();
		await complete(made);
		await publishJob.run(made.context, { jobId: made.jobId });
		const stranger = { session: session(), id: crypto.randomUUID() };

		await expect(updateJob.run(made.context, { jobId: made.jobId, role: "X" })).rejects.toThrow(
			ToolError,
		);
		await expect(
			setSkills.run(made.context, { jobId: made.jobId, skills: ["Go"] }),
		).rejects.toThrow("no longer a draft");
		await expect(getJob.run(stranger, { jobId: made.jobId })).rejects.toThrow("No such job");
	});
});

describe("set-budget", () => {
	it("caps only the stages sent, and lifts a cap sent as null", async () => {
		const { context, jobId } = await draft();

		await setBudget.run(context, { jobId, "candidate-analysis": 150, assessment: 20 });
		const reply = await setBudget.run(context, {
			jobId,
			assessment: null,
			"screening-interview": 45,
		});

		expect(reply.output).toEqual({ ok: true });
		expect(shownJob(reply).budget).toEqual({
			"candidate-analysis": 150,
			"screening-interview": 45,
			assessment: null,
			"technical-interview": null,
		});
	});

	it("refuses a published job's budget, and another organisation's job", async () => {
		const made = await draft();
		await complete(made);
		await publishJob.run(made.context, { jobId: made.jobId });

		await expect(setBudget.run(made.context, { jobId: made.jobId, assessment: 5 })).rejects.toThrow(
			"no longer a draft",
		);
		await expect(
			setBudget.run({ session: session(), id: crypto.randomUUID() }, { jobId: made.jobId }),
		).rejects.toThrow("No such job");
	});
});

describe("publish-job", () => {
	it("says what a draft lacks, publishing nothing", async () => {
		const { context, jobId } = await draft();

		expect((await publishJob.run(context, { jobId })).output).toEqual({
			published: false,
			missing: [
				"role",
				"description",
				"seniority",
				"employmentType",
				"workplace",
				"locationId",
				"assessmentId",
				"questionId",
				"skills",
			],
		});
	});

	it("opens a complete draft with its public link, and counts a retry as published", async () => {
		const made = await draft();
		await complete(made);

		const first = await publishJob.run(made.context, { jobId: made.jobId });
		const again = await publishJob.run(made.context, { jobId: made.jobId });

		expect(first.output).toEqual({ published: true, link: expect.any(String) });
		if (!first.output.published) throw new Error("it should be published");
		expect(first.output.link).toMatch(/^https:\/\/xhire\.net\/[a-z0-9]+$/iu);
		expect(shownJob(first)).toMatchObject({ status: "open" });
		expect(again).toEqual(first);
	});
});

describe("close-job", () => {
	it("closes an open job, counts a retry as closed, and refuses a draft", async () => {
		const made = await draft();
		await expect(closeJob.run(made.context, { jobId: made.jobId })).rejects.toThrow(
			"Only an open job",
		);
		await complete(made);
		await publishJob.run(made.context, { jobId: made.jobId });

		const closed = await closeJob.run(made.context, { jobId: made.jobId });
		const again = await closeJob.run(made.context, { jobId: made.jobId });

		expect(closed.output).toEqual({ ok: true });
		expect(shownJob(closed).status).toBe("closed");
		expect(again).toEqual(closed);
	});
});

describe("publish-job on a job that is not a draft", () => {
	it("refuses a closed job", async () => {
		const made = await draft();
		await complete(made);
		await publishJob.run(made.context, { jobId: made.jobId });
		await closeJob.run(made.context, { jobId: made.jobId });

		await expect(publishJob.run(made.context, { jobId: made.jobId })).rejects.toThrow(
			"Only a draft can be published",
		);
	});
});

describe("list-jobs", () => {
	it("lists the organisation's jobs, newest first, with their links once published", async () => {
		const context = { session: session(), id: crypto.randomUUID() };
		const older = await draft(context);
		await complete(older);
		await publishJob.run(context, { jobId: older.jobId });
		const newer = await draft({ session: context.session, id: crypto.randomUUID() });

		const { jobs, next } = (await listJobs.run(context, {})).output;

		expect(jobs.map((job) => job.id)).toEqual([newer.jobId, older.jobId]);
		expect(jobs.at(0)?.link).toBeNull();
		expect(jobs.at(1)).toMatchObject({ status: "open", skills: ["TypeScript", "Go"] });
		expect(next).toBeNull();
	});

	it("pages on, from the cursor each page gives", async () => {
		const context = { session: session(), id: crypto.randomUUID() };
		const made = await Promise.all(
			Array.from({ length: 25 }, () =>
				draft({ session: context.session, id: crypto.randomUUID() }),
			),
		);

		const first = (await listJobs.run(context, {})).output;
		if (first.next === null) throw new Error("25 jobs should take two pages");
		const second = (await listJobs.run(context, { after: first.next })).output;

		expect(first.jobs).toHaveLength(20);
		expect(second).toMatchObject({ next: null });
		expect(new Set([...first.jobs, ...second.jobs].map((job) => job.id))).toEqual(
			new Set(made.map(({ jobId }) => jobId)),
		);
	});
});
