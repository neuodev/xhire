import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import { models } from "@xhire/db/node";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { readJobDbState, signalApplications } from "@/activities/job";

beforeAll(() => {
	memoryDb();
});

beforeEach(() => {
	vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("readJobDbState", () => {
	it("reads the job's applications", async () => {
		const applicationId = await application({ linkedin: null });
		const applied = await models.applications.byId(applicationId);
		if (applied === null) throw new Error("the application should exist");

		expect(await readJobDbState(applied.jobId)).toEqual({ applicationIds: [applicationId] });
	});

	it("fails without retry for a job that does not exist", async () => {
		const error = await readJobDbState(crypto.randomUUID()).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "JobNotFound" });
	});
});

describe("signalApplications", () => {
	it("starts each application's workflow over the HTTP API, with its applied signal", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json({ runId: "run", started: true }));
		const applicationIds = [crypto.randomUUID(), crypto.randomUUID()];

		await signalApplications({ applicationIds });

		expect(fetch.mock.calls.map(([url]) => url)).toEqual(
			applicationIds.map(
				(id) =>
					`http://localhost:7243/api/v1/namespaces/default/workflows/application-${id}/signal-with-start/applied`,
			),
		);
	});

	it("fails when Temporal refuses, so the activity tries them all again", async () => {
		vi.spyOn(globalThis, "fetch").mockImplementation(
			async () => new Response("unavailable", { status: 503 }),
		);

		await expect(signalApplications({ applicationIds: [crypto.randomUUID()] })).rejects.toThrow(
			"HTTP 503",
		);
	});
});
