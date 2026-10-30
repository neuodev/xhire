import { afterEach, describe, expect, it, vi } from "vitest";

import { AgentArgsSchema, type AgentInput } from "@/agent";
import { Workflows } from "@/client";

const applicationId = "0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90";
const workflows = new Workflows({ url: "http://localhost:7243", apiKey: "jwt" });

/** Answers the next request, and returns the mock to inspect it. */
function respond(status: number, body: object) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("workflows.application.signal", () => {
	it("signals with start over the HTTP API, with the JWT and plain JSON", async () => {
		const fetch = respond(200, { runId: "run", started: true });

		expect(await workflows.application.signal(applicationId, { kind: "applied" })).toBe("started");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/application-${applicationId}/signal-with-start/application-event`,
		);
		expect(init).toMatchObject({ method: "POST", headers: { authorization: "Bearer jwt" } });
		expect(JSON.parse(String(init?.body))).toEqual({
			workflowType: { name: "application" },
			taskQueue: { name: "main" },
			input: [{ applicationId }],
			signalInput: [{ kind: "applied" }],
		});
	});

	it("signals the run already open, when there is one", async () => {
		respond(200, { runId: "run" });

		expect(await workflows.application.signal(applicationId, { kind: "applied" })).toBe(
			"signalled",
		);
	});

	it("throws with Temporal's message when it refuses", async () => {
		respond(403, { code: 7, message: "Request unauthorized." });

		await expect(workflows.application.signal(applicationId, { kind: "applied" })).rejects.toThrow(
			/Temporal refused POST workflows\/application-.*\/signal-with-start\/application-event \(HTTP 403\): .*Request unauthorized/,
		);
	});

	it("refuses an id that is not an application's before calling Temporal", async () => {
		const fetch = respond(200, { runId: "run" });

		await expect(workflows.application.signal("1", { kind: "applied" })).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("workflows.application.terminate", () => {
	it("ends the application's open run over the HTTP API, saying why", async () => {
		const fetch = respond(200, {});

		expect(await workflows.application.terminate(applicationId, "Rewound")).toBe("terminated");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/application-${applicationId}/terminate`,
		);
		expect(init).toMatchObject({ method: "POST", headers: { authorization: "Bearer jwt" } });
		expect(JSON.parse(String(init?.body))).toEqual({ reason: "Rewound" });
	});

	it("says not-running when no run is open, as Temporal answers 404", async () => {
		respond(404, { code: 5, message: "workflow execution already completed" });

		expect(await workflows.application.terminate(applicationId, "Rewound")).toBe("not-running");
	});

	it("throws with Temporal's message on any other refusal", async () => {
		respond(403, { code: 7, message: "Request unauthorized." });

		await expect(workflows.application.terminate(applicationId, "Rewound")).rejects.toThrow(
			/HTTP 403.*Request unauthorized/,
		);
	});
});

/** Answers each request in turn with the next body, and returns the mock to inspect them. */
function respondInTurn(...bodies: object[]) {
	const fetch = vi.spyOn(globalThis, "fetch");
	for (const body of bodies)
		fetch.mockResolvedValueOnce(new Response(JSON.stringify(body), { status: 200 }));
	return fetch;
}

/** A run's first event, continued as new from `previous` when there is one. */
function started(previous?: string) {
	return {
		eventId: "1",
		eventType: "EVENT_TYPE_WORKFLOW_EXECUTION_STARTED",
		workflowExecutionStartedEventAttributes:
			previous === undefined ? {} : { continuedExecutionRunId: previous },
	};
}

/** The activity scheduled at `eventId`, by the workflow task completed at `completedAt`. */
function scheduled(
	name: string,
	{ eventId, completedAt }: { eventId: string; completedAt: string },
) {
	return {
		eventId,
		eventType: "EVENT_TYPE_ACTIVITY_TASK_SCHEDULED",
		activityTaskScheduledEventAttributes: {
			activityType: { name },
			workflowTaskCompletedEventId: completedAt,
		},
	};
}

describe("workflows.application.assessmentAssignment", () => {
	const historyUrl = `http://localhost:7243/api/v1/namespaces/default/workflows/application-${applicationId}/history`;

	it("finds the workflow task that scheduled the assignment in the latest run", async () => {
		const fetch = respondInTurn({
			history: {
				events: [
					started(),
					scheduled("sendAssessmentEmail", { eventId: "4", completedAt: "3" }),
					scheduled("assignAssessment", { eventId: "12", completedAt: "11" }),
				],
			},
		});

		expect(await workflows.application.assessmentAssignment(applicationId)).toEqual({
			runId: null,
			eventId: "11",
		});
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(`${historyUrl}?`);
		expect(init).toMatchObject({ method: "GET", headers: { authorization: "Bearer jwt" } });
	});

	it("reads the history page after page, then the run it continued as new from", async () => {
		const fetch = respondInTurn(
			{ history: { events: [started("run-1")] }, nextPageToken: "CAE=" },
			{},
			{
				history: {
					events: [started(), scheduled("assignAssessment", { eventId: "9", completedAt: "8" })],
				},
			},
		);

		expect(await workflows.application.assessmentAssignment(applicationId)).toEqual({
			runId: "run-1",
			eventId: "8",
		});
		expect(fetch.mock.calls.map(([url]) => url)).toEqual([
			`${historyUrl}?`,
			`${historyUrl}?nextPageToken=CAE%3D`,
			`${historyUrl}?execution.runId=run-1`,
		]);
	});

	it("is null when no run ever assigned it", async () => {
		respondInTurn({ history: { events: [started()] } });

		expect(await workflows.application.assessmentAssignment(applicationId)).toBeNull();
	});
});

describe("workflows.application.rewindTo", () => {
	it("resets the run to the assignment, sending none of the signals since again", async () => {
		const fetch = respondInTurn({ runId: "run-2" });

		expect(
			await workflows.application.rewindTo(applicationId, {
				assignment: { runId: "run-1", eventId: "11" },
				reason: "Rewound",
			}),
		).toBe("run-2");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/application-${applicationId}/reset`,
		);
		expect(JSON.parse(String(init?.body))).toEqual({
			workflowExecution: { workflowId: `application-${applicationId}`, runId: "run-1" },
			reason: "Rewound",
			workflowTaskFinishEventId: "11",
			requestId: expect.any(String),
			resetReapplyExcludeTypes: ["RESET_REAPPLY_EXCLUDE_TYPE_SIGNAL"],
		});
	});

	it("resets the latest run when the assignment names none", async () => {
		const fetch = respondInTurn({ runId: "run-2" });

		await workflows.application.rewindTo(applicationId, {
			assignment: { runId: null, eventId: "11" },
			reason: "Rewound",
		});

		const [, init] = fetch.mock.calls.at(0) ?? [];
		expect(JSON.parse(String(init?.body))).toMatchObject({
			workflowExecution: { workflowId: `application-${applicationId}` },
		});
	});
});

describe("workflows.agent.send", () => {
	const sessionId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
	const args = AgentArgsSchema.parse({
		sessionId,
		orgId: "org_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa",
		userId: "user_2Z8sQ8gGNEc4UvQ0Lq7c1sOBbXa",
		locale: "en",
	});
	const message: AgentInput = {
		kind: "message",
		id: applicationId,
		text: "Publish it",
		page: { path: "/r/agent", jobId: null },
	};

	it("hands the session's run the input, starting it under the session's id", async () => {
		const fetch = respond(200, { runId: "run", started: true });

		expect(await workflows.agent.send(args, message)).toBe("started");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/agent-${sessionId}/signal-with-start/agent-input`,
		);
		expect(JSON.parse(String(init?.body))).toEqual({
			workflowType: { name: "agent" },
			taskQueue: { name: "main" },
			input: [args],
			signalInput: [message],
		});
	});

	it("refuses an empty message before calling Temporal", async () => {
		const fetch = respond(200, { runId: "run" });

		await expect(workflows.agent.send(args, { ...message, text: " " })).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});
