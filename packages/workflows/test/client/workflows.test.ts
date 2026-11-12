import {
	ApplicationIdSchema,
	InterviewIdSchema,
	JobIdSchema,
	newEventId,
	PlaygroundCallIdSchema,
} from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AgentArgsSchema, type AgentInput } from "@/agent";
import { Workflows } from "@/client";

const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const workflows = new Workflows({
	url: "http://localhost:7243",
	apiKey: "jwt",
	deployment: "main",
});

/** The same Temporal, as the preview deployment reaches it. */
const preview = new Workflows({
	url: "http://localhost:7243",
	apiKey: "jwt",
	deployment: "preview",
});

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

		expect(await workflows.application.signal(applicationId, "applied", {})).toBe("started");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/main%3Aapplication-${applicationId}/signal-with-start/applied`,
		);
		expect(init).toMatchObject({ method: "POST", headers: { authorization: "Bearer jwt" } });
		expect(JSON.parse(String(init?.body))).toEqual({
			workflowType: { name: "application" },
			taskQueue: { name: "main" },
			input: [{ applicationId }],
			signalInput: [{}],
		});
	});

	it("reaches preview's workflow under its prefixed id", async () => {
		const fetch = respond(200, { runId: "run", started: true });

		await preview.application.signal(applicationId, "applied", {});

		const [url] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/preview%3Aapplication-${applicationId}/signal-with-start/applied`,
		);
	});

	it("sends each event on its own signal, its payload without the name", async () => {
		const fetch = respond(200, { runId: "run" });
		const changed = {
			interviewId: InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c"),
		};

		await workflows.application.signal(applicationId, "interview-changed", changed);

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toMatch(/\/signal-with-start\/interview-changed$/);
		expect(JSON.parse(String(init?.body)).signalInput).toEqual([changed]);
	});

	it("signals the run already open, when there is one", async () => {
		respond(200, { runId: "run" });

		expect(await workflows.application.signal(applicationId, "applied", {})).toBe("signalled");
	});

	it("throws with Temporal's message when it refuses", async () => {
		respond(403, { code: 7, message: "Request unauthorized." });

		await expect(workflows.application.signal(applicationId, "applied", {})).rejects.toThrow(
			/Temporal refused POST workflows\/main%3Aapplication-.*\/signal-with-start\/applied \(HTTP 403\): .*Request unauthorized/,
		);
	});

	it("refuses an id that is not an application's, or a payload not its signal's, before calling Temporal", async () => {
		const fetch = respond(200, { runId: "run" });

		/** An id that is not an application's, as an untyped caller could send it. */
		const unknown = JSON.parse('"1"');
		await expect(workflows.application.signal(unknown, "applied", {})).rejects.toThrow();
		/** An opening with no time, as an untyped caller could send it. */
		const undated = JSON.parse('{ "openedAt": "today" }');
		await expect(
			workflows.application.signal(applicationId, "assessment-opened", undated),
		).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("workflows.job.signal", () => {
	const jobId = JobIdSchema.parse("7c9e6679-7425-40de-944b-e07fc1f90ae7");

	it("signals with start over the HTTP API, with the job as the run's argument", async () => {
		const fetch = respond(200, { runId: "run", started: true });

		expect(await workflows.job.signal(jobId, "applied", { applicationId })).toBe("started");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/main%3Ajob-${jobId}/signal-with-start/applied`,
		);
		expect(JSON.parse(String(init?.body))).toMatchObject({
			workflowType: { name: "job" },
			input: [{ jobId }],
			signalInput: [{ applicationId }],
		});
	});

	it("refuses an id that is not a job's, or a payload not its signal's, before calling Temporal", async () => {
		const fetch = respond(200, { runId: "run" });
		/** An application with no id, as an untyped caller could send it. */
		const unnamed = JSON.parse('{ "applicationId": "1" }');
		/** An id that is not a job's, as an untyped caller could send it. */
		const unknown = JSON.parse('"1"');

		await expect(workflows.job.signal(unknown, "resume", {})).rejects.toThrow();
		await expect(workflows.job.signal(jobId, "applied", unnamed)).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("workflows.application.terminate", () => {
	it("ends the application's open run over the HTTP API, saying why", async () => {
		const fetch = respond(200, {});

		expect(await workflows.application.terminate(applicationId, "Rewound")).toBe("terminated");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/main%3Aapplication-${applicationId}/terminate`,
		);
		expect(init).toMatchObject({ method: "POST", headers: { authorization: "Bearer jwt" } });
		expect(JSON.parse(String(init?.body))).toEqual({ reason: "Rewound" });
	});

	it("ends preview's run under its prefixed id", async () => {
		const fetch = respond(200, {});

		await preview.application.terminate(applicationId, "Rewound");

		const [url] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/preview%3Aapplication-${applicationId}/terminate`,
		);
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

describe("workflows.agent.send", () => {
	const sessionId = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";
	const args = AgentArgsSchema.parse({
		sessionId,
		orgId: "5d2a9c41-6e3b-4f8a-b1c7-9e0f2d4a6b8c",
		userId: "8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a",
		locale: "en",
	});
	const message: Extract<AgentInput, { kind: "message" }> = {
		kind: "message",
		id: newEventId(),
		text: "Publish it",
		page: { path: "/r/agent", jobId: null },
	};

	it("hands the session's run the input, starting it under the session's id", async () => {
		const fetch = respond(200, { runId: "run", started: true });

		expect(await workflows.agent.send(args, message)).toBe("started");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/main%3Aagent-${sessionId}/signal-with-start/agent-input`,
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

describe("workflows.callPlayground.end", () => {
	const callId = PlaygroundCallIdSchema.parse("5d1c8e2a-7b3f-4a9e-b6c1-2e8f4a7d9b03");

	it("tells the call's run the call ended, starting it under the call's id", async () => {
		const fetch = respond(200, { runId: "run", started: true });

		expect(await workflows.callPlayground.end({ callId })).toBe("started");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/main%3Acall-playground-${callId}/signal-with-start/call-ended`,
		);
		expect(JSON.parse(String(init?.body))).toEqual({
			workflowType: { name: "call-playground" },
			taskQueue: { name: "main" },
			input: [{ callId }],
			signalInput: [{}],
		});
	});

	it("stops the call's run over the HTTP API, saying why, and says when none runs", async () => {
		const fetch = respond(200, {});

		expect(await workflows.callPlayground.terminate({ callId }, "Deleted")).toBe("terminated");

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`http://localhost:7243/api/v1/namespaces/default/workflows/main%3Acall-playground-${callId}/terminate`,
		);
		expect(JSON.parse(String(init?.body))).toEqual({ reason: "Deleted" });

		respond(404, { code: 5, message: "workflow execution already completed" });
		expect(await workflows.callPlayground.terminate({ callId }, "Deleted")).toBe("not-running");
	});

	it("refuses an id that is not a call's before calling Temporal", async () => {
		const fetch = respond(200, { runId: "run" });

		/** An id that is not a call's, as an untyped caller could send it. */
		const unknown = JSON.parse('"1"');
		await expect(workflows.callPlayground.end({ callId: unknown })).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});
