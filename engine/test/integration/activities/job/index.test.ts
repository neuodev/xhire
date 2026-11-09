import { ApplicationFailure } from "@temporalio/activity";
import { application, memoryDb } from "@test/db";
import { egp, newApplicationId, newJobId, newTransactionId, UserIdSchema } from "@xhire/common";
import { models } from "@xhire/db/node";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { loadApplication } from "@/activities/application";
import {
	advanceApplications,
	decideNextRound,
	readJobDbState,
	signalApplications,
	signalPhaseReached,
} from "@/activities/job";

/** Credit enough for every stage, for the application's organisation. */
const CREDIT = egp(10_000).units;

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

/** An application read and paid for, at rest until its job moves it on. */
async function analyzedApplication() {
	const applicationId = await application({ linkedin: null });
	const { jobId, orgId } = await loadApplication(applicationId);
	await models.transactions.grant({
		orgId,
		actorId: UserIdSchema.parse("user_2Zadmin"),
		amount: CREDIT,
		note: "Pilot",
	});
	const charge = await models.transactions.hold({
		id: newTransactionId(),
		applicationId,
		stage: "analysis",
	});
	if (charge === null) throw new Error("the stage should be held");
	await models.transactions.settle(charge.id);
	return { applicationId, jobId };
}

describe("readJobDbState", () => {
	it("reads the job's applications, each one nothing has happened to still being read", async () => {
		const applicationId = await application({ linkedin: null });
		const applied = await models.applications.byId(applicationId);
		if (applied === null) throw new Error("the application should exist");

		expect(await readJobDbState(applied.jobId)).toEqual({
			applications: [
				{
					id: applicationId,
					phase: { name: "analysis", sub: "reading" },
					released: false,
					version: 0,
				},
			],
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
			amount: CREDIT,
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
			applications: [
				{
					id: applicationId,
					phase: { name: "analysis", sub: "analyzed" },
					released: true,
					version: 0,
				},
			],
		});
	});

	it("reads an application still at the phase a move left as already moved on", async () => {
		const { applicationId, jobId } = await analyzedApplication();
		const from = { name: "analysis", sub: "analyzed" } as const;
		const to = { name: "screening", sub: "inviting" } as const;

		await models.applications.reserveAdvances([{ applicationId, from, to }]);

		expect(await readJobDbState(jobId)).toMatchObject({
			applications: [{ id: applicationId, phase: to }],
		});
	});

	it("goes by D1 for an application that has gone on from the phase a move left", async () => {
		const { applicationId, jobId } = await analyzedApplication();

		await models.applications.reserveAdvances([
			{
				applicationId,
				from: { name: "assessment", sub: "evaluated" },
				to: { name: "technical", sub: "inviting" },
			},
		]);

		expect(await readJobDbState(jobId)).toMatchObject({
			applications: [{ id: applicationId, phase: { name: "analysis", sub: "analyzed" } }],
		});
	});

	it("reads how many times each application has reported", async () => {
		const { applicationId, jobId } = await analyzedApplication();

		await models.applications.recordPhaseReported(applicationId);
		await models.applications.recordPhaseReported(applicationId);

		expect(await readJobDbState(jobId)).toMatchObject({
			applications: [{ id: applicationId, version: 2 }],
		});
	});

	it("fails without retry for a job that does not exist", async () => {
		const error = await readJobDbState(newJobId()).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "JobNotFound" });
	});
});

describe("decideNextRound", () => {
	it("decides from the job's caps, credit and scores", async () => {
		const applicationId = await application({ linkedin: null });
		const { jobId, orgId } = await loadApplication(applicationId);
		await models.transactions.grant({
			orgId,
			actorId: UserIdSchema.parse("user_2Zadmin"),
			amount: CREDIT,
			note: "Pilot",
		});

		const decision = await decideNextRound({
			jobId,
			phaseByReleasedApplication: {},
			unreleasedCount: 1,
		});

		expect(decision).toEqual({ releaseCount: 1, advances: [], wakeAt: null });
	});

	it("moves nobody for a job that is not open", async () => {
		const applicationId = await application({ linkedin: null });
		const { jobId, orgId } = await loadApplication(applicationId);
		await models.jobs.close(orgId, jobId);

		expect(
			await decideNextRound({ jobId, phaseByReleasedApplication: {}, unreleasedCount: 5 }),
		).toEqual({
			releaseCount: 0,
			advances: [],
			wakeAt: null,
		});
	});

	it("fails without retry for a job that does not exist", async () => {
		const error = await decideNextRound({
			jobId: newJobId(),
			phaseByReleasedApplication: {},
			unreleasedCount: 0,
		}).catch((e) => e);

		expect(error).toMatchObject({ nonRetryable: true, type: "JobNotFound" });
	});
});

describe("signalPhaseReached", () => {
	it("tells the job's workflow over the HTTP API, starting it when no run is open", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json({ runId: "run" }));
		const { applicationId, jobId } = await analyzedApplication();
		const phase = { name: "screening", sub: "dormant" } as const;

		await signalPhaseReached({ jobId, applicationId, phase });

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/job-${jobId}/signal-with-start/phase-reached`,
		);
		expect(JSON.parse(String(init?.body))).toMatchObject({
			signalInput: [{ applicationId, phase, version: 1 }],
		});
	});

	it("counts the report in D1 before telling the job, each with a higher version", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json({ runId: "run" }));
		const { applicationId, jobId } = await analyzedApplication();
		const phase = { name: "analysis", sub: "analyzed" } as const;

		await signalPhaseReached({ jobId, applicationId, phase });
		await signalPhaseReached({ jobId, applicationId, phase });

		const [, init] = fetch.mock.calls.at(1) ?? [];
		expect(JSON.parse(String(init?.body))).toMatchObject({ signalInput: [{ version: 2 }] });
		expect(await readJobDbState(jobId)).toMatchObject({ applications: [{ version: 2 }] });
	});
});

describe("advanceApplications", () => {
	it("tells each application to move on from the phase it was seen at, over the HTTP API", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockImplementation(async () => Response.json({ runId: "run" }));
		const applicationId = await application({ linkedin: null });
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

	it("has written the move down by the time Temporal is told", async () => {
		const { applicationId, jobId } = await analyzedApplication();
		const from = { name: "analysis", sub: "analyzed" } as const;
		const to = { name: "screening", sub: "inviting" } as const;
		const seen: unknown[] = [];
		vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
			seen.push(await readJobDbState(jobId));
			return Response.json({ runId: "run" });
		});

		await advanceApplications({ advances: [{ applicationId, from, to }] });

		expect(seen).toMatchObject([{ applications: [{ id: applicationId, phase: to }] }]);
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
