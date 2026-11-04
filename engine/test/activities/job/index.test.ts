import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import { newApplicationId, newJobId, newTransactionId, UserIdSchema } from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadApplication } from "@/activities/application";
import {
	advanceApplications,
	readJobDbState,
	signalApplications,
	signalPhaseReached,
} from "@/activities/job";

/** Credit enough for every stage, for the application's organisation. */
const CREDIT_PIASTRES = 1_000_000;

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
	it("reads the job's applications, each one nothing has happened to still being read", async () => {
		const applicationId = await application({ linkedin: null });
		const applied = await models.applications.byId(applicationId);
		if (applied === null) throw new Error("the application should exist");

		expect(await readJobDbState(applied.jobId)).toEqual({
			applications: [{ id: applicationId, phase: { name: "analysis", sub: "reading" } }],
		});
	});

	it("works out each application's phase and sub-phase, as its own workflow would", async () => {
		const applicationId = await application({ linkedin: null });
		const applied = await models.applications.byId(applicationId);
		if (applied === null) throw new Error("the application should exist");
		const { orgId } = await loadApplication(applicationId);
		await models.transactions.grant({
			orgId,
			actorId: UserIdSchema.parse("user_2Zadmin"),
			amount: CREDIT_PIASTRES,
			note: "Pilot",
		});
		const charge = await models.transactions.hold({
			id: newTransactionId(),
			applicationId,
			stage: "analysis",
		});
		if (charge === null) throw new Error("the stage should be held");
		await models.transactions.settle(charge.id);

		expect(await readJobDbState(applied.jobId)).toEqual({
			applications: [{ id: applicationId, phase: { name: "analysis", sub: "analyzed" } }],
		});
	});

	it("fails without retry for a job that does not exist", async () => {
		const error = await readJobDbState(newJobId()).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "JobNotFound" });
	});
});

describe("signalPhaseReached", () => {
	it("tells the job's workflow over the HTTP API, starting it when no run is open", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json({ runId: "run" }));
		const jobId = newJobId();
		const applicationId = newApplicationId();
		const phase = { name: "screening", sub: "expired" } as const;

		await signalPhaseReached({ jobId, applicationId, phase });

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/job-${jobId}/signal-with-start/phase-reached`,
		);
		expect(JSON.parse(String(init?.body))).toMatchObject({
			signalInput: [{ applicationId, phase }],
		});
	});
});

describe("advanceApplications", () => {
	it("tells each application to move on from the phase it was seen at, over the HTTP API", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json({ runId: "run" }));
		const applicationId = newApplicationId();
		const from = { name: "assessment", sub: "evaluated" } as const;

		await advanceApplications({
			advances: [{ applicationId, from, to: { name: "technical", sub: "inviting" } }],
		});

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/application-${applicationId}/signal-with-start/advance`,
		);
		expect(JSON.parse(String(init?.body))).toMatchObject({ signalInput: [{ from }] });
	});
});

describe("signalApplications", () => {
	it("starts each application's workflow over the HTTP API, with its applied signal", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json({ runId: "run", started: true }));
		const applicationIds = [newApplicationId(), newApplicationId()];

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

		await expect(signalApplications({ applicationIds: [newApplicationId()] })).rejects.toThrow(
			"HTTP 503",
		);
	});
});
