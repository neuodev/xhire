import { session } from "@test/agent/fixtures";
import { application, memoryDb } from "@test/db";
import { newJobId } from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { getApplicant, listApplicants } from "@/agent/tools/applicants";

beforeAll(() => {
	memoryDb();
});

beforeEach(() => {
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

/** An applicant to a job, and a session in the job's organisation, in `locale`. */
async function applied(locale: "ar" | "en" = "en") {
	const applicationId = await application({ linkedin: "sara-ahmed" });
	const found = await models.applications.byId(applicationId);
	if (found === null) throw new Error("the application should exist");
	const job = await models.jobs.readJob(found.jobId);
	if (job === null) throw new Error("the job should exist");
	const context = { session: { ...session(locale), orgId: job.orgId }, id: crypto.randomUUID() };
	return { context, jobId: job.id, applicationId, userId: found.userId };
}

/** Clerk answering with this user, Sara Ahmed, by their id. */
function clerkKnows(userId: string) {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(
		Response.json([
			{
				id: userId,
				first_name: "Sara",
				last_name: "Ahmed",
				primary_email_address_id: "idn_1",
				email_addresses: [{ id: "idn_1", email_address: "sara@example.com" }],
			},
		]),
	);
}

describe("list-applicants", () => {
	it("lists a job's applicants with their names from Clerk, and how many there are", async () => {
		const { context, jobId, applicationId, userId } = await applied();
		const fetch = clerkKnows(userId);

		const { output: listed } = await listApplicants.run(context, { jobId, sort: "newest" });

		expect(listed).toEqual({
			total: 1,
			next: null,
			applicants: [
				{
					applicationId,
					name: "Sara Ahmed",
					email: "sara@example.com",
					location: expect.stringContaining("Maadi"),
					experienceYears: 5,
					salary: { min: 20_000, max: 30_000 },
					appliedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/u),
				},
			],
		});
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toContain(`user_id=${userId}`);
		expect(init).toMatchObject({ headers: { authorization: "Bearer sk_test" } });
	});

	it("names no one Clerk no longer has, and refuses another organisation's job", async () => {
		const { context, jobId } = await applied();
		vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json([]));

		const { output: listed } = await listApplicants.run(context, { jobId, sort: "experience" });

		expect(listed.applicants.at(0)).toMatchObject({ name: null, email: null });
		expect(listed.next).toBeNull();
		await expect(
			listApplicants.run(
				{ session: session(), id: crypto.randomUUID() },
				{ jobId, sort: "newest" },
			),
		).rejects.toThrow("No such job");
	});
});

describe("get-applicant", () => {
	it("reads one applicant in full, their links and skills too", async () => {
		const { context, jobId, applicationId, userId } = await applied("ar");
		clerkKnows(userId);

		const { output: applicant } = await getApplicant.run(context, { jobId, applicationId });

		expect(applicant).toMatchObject({
			applicationId,
			name: "Sara Ahmed",
			phone: "+201001234567",
			linkedin: "sara-ahmed",
			github: null,
			skills: [],
		});
		expect(applicant.location).toContain("المعادي");
	});

	it("refuses an applicant to another job", async () => {
		const { context, applicationId } = await applied();

		await expect(getApplicant.run(context, { jobId: newJobId(), applicationId })).rejects.toThrow(
			"No such applicant",
		);
	});
});
