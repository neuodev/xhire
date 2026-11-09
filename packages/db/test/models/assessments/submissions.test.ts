import { application } from "@test/seed";
import type { ApplicationId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { Submissions } from "@/models/assessments/submissions";

const submissions = new Submissions();

/** The repository the candidate submits. */
const REPOSITORY_URL = "https://github.com/galal/rate-limiter";

/** A fresh application, its job's assessment assigned at 1. */
async function assigned(): Promise<ApplicationId> {
	const { applicationId } = await application();
	await submissions.assign({ applicationId, assignedAt: 1 });
	return applicationId;
}

/** A fresh application, assigned at 1 and opened at 2. */
async function opened(): Promise<ApplicationId> {
	const applicationId = await assigned();
	await submissions.open({ applicationId, openedAt: 2 });
	return applicationId;
}

describe("Submissions.assign", () => {
	it("assigns the assessment, once however many times it is asked", async () => {
		const { applicationId } = await application();

		const first = await submissions.assign({ applicationId, assignedAt: 1 });
		const again = await submissions.assign({ applicationId, assignedAt: 2 });

		expect(first).toEqual({
			applicationId,
			assignedAt: 1,
			openedAt: null,
			submittedAt: null,
			repositoryUrl: null,
			dormantAt: null,
		});
		expect(again).toEqual(first);
	});
});

describe("Submissions.get", () => {
	it("gives null before the assessment is assigned", async () => {
		const { applicationId } = await application();

		expect(await submissions.readSubmission(applicationId)).toBeNull();
	});
});

describe("Submissions.ofCandidate", () => {
	it("gives the candidate their submission and what they read of the assessment", async () => {
		const { userId, applicationId } = await application();
		await submissions.assign({ applicationId, assignedAt: 1 });

		expect(await submissions.readCandidateSubmission({ userId, applicationId })).toEqual({
			submission: await submissions.readSubmission(applicationId),
			assessment: {
				title: "Prepaid wallet metering API",
				instructions: "## Context\n\nA metering service.",
				durationMinutes: 360,
			},
		});
	});

	it("gives null before the assessment is assigned, or to someone else", async () => {
		const { userId, applicationId } = await application();
		const other = await application();
		await submissions.assign({ applicationId: other.applicationId, assignedAt: 1 });

		expect(await submissions.readCandidateSubmission({ userId, applicationId })).toBeNull();
		expect(
			await submissions.readCandidateSubmission({ userId, applicationId: other.applicationId }),
		).toBeNull();
	});
});

describe("Submissions.grading", () => {
	it("gives the instructions and the checks the submission is graded against", async () => {
		const applicationId = await assigned();

		expect(await submissions.readGrading(applicationId)).toEqual({
			instructions: "## Context\n\nA metering service.",
			rubric: ["Creating an account yields a balance of 0."],
		});
	});

	it("gives null before the assessment is assigned", async () => {
		const { applicationId } = await application();

		expect(await submissions.readGrading(applicationId)).toBeNull();
	});
});

describe("Submissions.open", () => {
	it("keeps the first time the candidate opened it", async () => {
		const applicationId = await opened();

		await submissions.open({ applicationId, openedAt: 3 });

		expect(await submissions.readSubmission(applicationId)).toMatchObject({ openedAt: 2 });
	});
});

describe("Submissions.submit", () => {
	it("accepts the repository once the candidate opened it", async () => {
		const applicationId = await opened();

		expect(
			await submissions.submit({ applicationId, repositoryUrl: REPOSITORY_URL, submittedAt: 3 }),
		).toBe(true);
		expect(await submissions.readSubmission(applicationId)).toMatchObject({
			repositoryUrl: REPOSITORY_URL,
			submittedAt: 3,
		});
	});

	it("refuses one before the candidate opened it", async () => {
		const applicationId = await assigned();

		expect(
			await submissions.submit({ applicationId, repositoryUrl: REPOSITORY_URL, submittedAt: 3 }),
		).toBe(false);
		expect(await submissions.readSubmission(applicationId)).toMatchObject({ repositoryUrl: null });
	});

	it("refuses a second submission, keeping the first", async () => {
		const applicationId = await opened();
		await submissions.submit({ applicationId, repositoryUrl: REPOSITORY_URL, submittedAt: 3 });

		const other = "https://github.com/galal/other";
		expect(await submissions.submit({ applicationId, repositoryUrl: other, submittedAt: 4 })).toBe(
			false,
		);
		expect(await submissions.readSubmission(applicationId)).toMatchObject({
			repositoryUrl: REPOSITORY_URL,
			submittedAt: 3,
		});
	});

	it("refuses a repository that is no URL", async () => {
		const applicationId = await opened();

		await expect(
			submissions.submit({ applicationId, repositoryUrl: "galal/rate-limiter", submittedAt: 3 }),
		).rejects.toThrow();
	});
});

describe("Submissions.markDormant", () => {
	it("marks the submission dormant, keeping the first moment", async () => {
		const applicationId = await assigned();

		await submissions.markDormant({ applicationId, dormantAt: 9, type: "start" });
		await submissions.markDormant({ applicationId, dormantAt: 10, type: "start" });

		expect(await submissions.readSubmission(applicationId)).toMatchObject({ dormantAt: 9 });
	});

	it("is woken by the candidate opening it", async () => {
		const applicationId = await assigned();
		await submissions.markDormant({ applicationId, dormantAt: 9, type: "start" });

		await submissions.open({ applicationId, openedAt: 10 });

		expect(await submissions.readSubmission(applicationId)).toMatchObject({
			openedAt: 10,
			dormantAt: null,
		});
	});

	it("is woken by the candidate submitting", async () => {
		const applicationId = await opened();
		await submissions.markDormant({ applicationId, dormantAt: 10, type: "submit" });

		await submissions.submit({ applicationId, repositoryUrl: REPOSITORY_URL, submittedAt: 11 });

		expect(await submissions.readSubmission(applicationId)).toMatchObject({
			submittedAt: 11,
			dormantAt: null,
		});
	});

	it("leaves a submission opened since the reminders to start it", async () => {
		const applicationId = await opened();

		await submissions.markDormant({ applicationId, dormantAt: 10, type: "start" });

		expect(await submissions.readSubmission(applicationId)).toMatchObject({ dormantAt: null });
	});

	it("leaves a submitted one as it is", async () => {
		const applicationId = await opened();
		await submissions.submit({ applicationId, repositoryUrl: REPOSITORY_URL, submittedAt: 3 });

		await submissions.markDormant({ applicationId, dormantAt: 10, type: "submit" });

		expect(await submissions.readSubmission(applicationId)).toMatchObject({ dormantAt: null });
	});
});
