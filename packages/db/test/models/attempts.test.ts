import { application } from "@test/seed";
import { describe, expect, it } from "vitest";

import { Attempts } from "@/models/attempts";

const attempts = new Attempts();

/** The repository the candidate submits. */
const REPOSITORY = "https://github.com/galal/rate-limiter";

/** A fresh application, invited to its job's assessment at 1. */
async function invited(): Promise<string> {
	const { applicationId } = await application();
	await attempts.invite({ applicationId, invitedAt: 1 });
	return applicationId;
}

/** A fresh application, invited at 1 and opened at 2. */
async function opened(): Promise<string> {
	const applicationId = await invited();
	await attempts.read({ applicationId, readAt: 2 });
	return applicationId;
}

describe("Attempts.invite", () => {
	it("invites the candidate, once however many times it is asked", async () => {
		const { applicationId } = await application();

		const first = await attempts.invite({ applicationId, invitedAt: 1 });
		const again = await attempts.invite({ applicationId, invitedAt: 2 });

		expect(first).toEqual({
			applicationId,
			invitedAt: 1,
			readAt: null,
			submittedAt: null,
			repository: null,
			dormantAt: null,
		});
		expect(again).toEqual(first);
	});
});

describe("Attempts.get", () => {
	it("gives null before the candidate is invited", async () => {
		const { applicationId } = await application();

		expect(await attempts.get(applicationId)).toBeNull();
	});
});

describe("Attempts.ofCandidate", () => {
	it("gives the candidate their attempt and what they read of the assessment", async () => {
		const { userId, applicationId } = await application();
		await attempts.invite({ applicationId, invitedAt: 1 });

		expect(await attempts.ofCandidate({ userId, applicationId })).toEqual({
			attempt: await attempts.get(applicationId),
			assessment: {
				title: "Prepaid wallet metering API",
				instructions: "## Context\n\nA metering service.",
				durationMinutes: 360,
			},
		});
	});

	it("gives null before the candidate is invited, or to someone else", async () => {
		const { userId, applicationId } = await application();
		const other = await application();
		await attempts.invite({ applicationId: other.applicationId, invitedAt: 1 });

		expect(await attempts.ofCandidate({ userId, applicationId })).toBeNull();
		expect(await attempts.ofCandidate({ userId, applicationId: other.applicationId })).toBeNull();
	});
});

describe("Attempts.read", () => {
	it("keeps the first time the candidate opened it", async () => {
		const applicationId = await opened();

		await attempts.read({ applicationId, readAt: 3 });

		expect(await attempts.get(applicationId)).toMatchObject({ readAt: 2 });
	});
});

describe("Attempts.submit", () => {
	it("accepts the repository once the candidate opened it", async () => {
		const applicationId = await opened();

		expect(await attempts.submit({ applicationId, repository: REPOSITORY, submittedAt: 3 })).toBe(
			true,
		);
		expect(await attempts.get(applicationId)).toMatchObject({
			repository: REPOSITORY,
			submittedAt: 3,
		});
	});

	it("refuses one before the candidate opened it", async () => {
		const applicationId = await invited();

		expect(await attempts.submit({ applicationId, repository: REPOSITORY, submittedAt: 3 })).toBe(
			false,
		);
		expect(await attempts.get(applicationId)).toMatchObject({ repository: null });
	});

	it("refuses a second submission, keeping the first", async () => {
		const applicationId = await opened();
		await attempts.submit({ applicationId, repository: REPOSITORY, submittedAt: 3 });

		const other = "https://github.com/galal/other";
		expect(await attempts.submit({ applicationId, repository: other, submittedAt: 4 })).toBe(false);
		expect(await attempts.get(applicationId)).toMatchObject({
			repository: REPOSITORY,
			submittedAt: 3,
		});
	});

	it("refuses a repository that is no URL", async () => {
		const applicationId = await opened();

		await expect(
			attempts.submit({ applicationId, repository: "galal/rate-limiter", submittedAt: 3 }),
		).rejects.toThrow();
	});
});

describe("Attempts.markDormant", () => {
	it("marks the attempt dormant, keeping the first moment", async () => {
		const applicationId = await invited();

		await attempts.markDormant({ applicationId, dormantAt: 9, line: "start" });
		await attempts.markDormant({ applicationId, dormantAt: 10, line: "start" });

		expect(await attempts.get(applicationId)).toMatchObject({ dormantAt: 9 });
	});

	it("is woken by the candidate opening it", async () => {
		const applicationId = await invited();
		await attempts.markDormant({ applicationId, dormantAt: 9, line: "start" });

		await attempts.read({ applicationId, readAt: 10 });

		expect(await attempts.get(applicationId)).toMatchObject({ readAt: 10, dormantAt: null });
	});

	it("is woken by the candidate submitting", async () => {
		const applicationId = await opened();
		await attempts.markDormant({ applicationId, dormantAt: 10, line: "submit" });

		await attempts.submit({ applicationId, repository: REPOSITORY, submittedAt: 11 });

		expect(await attempts.get(applicationId)).toMatchObject({ submittedAt: 11, dormantAt: null });
	});

	it("leaves an attempt opened since the reminders to start it", async () => {
		const applicationId = await opened();

		await attempts.markDormant({ applicationId, dormantAt: 10, line: "start" });

		expect(await attempts.get(applicationId)).toMatchObject({ dormantAt: null });
	});

	it("leaves a submitted attempt as it is", async () => {
		const applicationId = await opened();
		await attempts.submit({ applicationId, repository: REPOSITORY, submittedAt: 3 });

		await attempts.markDormant({ applicationId, dormantAt: 10, line: "submit" });

		expect(await attempts.get(applicationId)).toMatchObject({ dormantAt: null });
	});
});
