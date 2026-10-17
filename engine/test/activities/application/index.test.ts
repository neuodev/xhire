import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import { beforeAll, describe, expect, it } from "vitest";

import { loadApplication } from "@/activities/application";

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
