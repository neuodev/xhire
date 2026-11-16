/**
 * Temporal's HTTP API, faked for the agent's tests, so none needs the local stack's Temporal: every
 * request the agent sends it (@xhire/common, hosts: http://localhost:7243 in development) is kept
 * and answered as Temporal answers a signal that started a run; every other request goes out as it
 * was. Made again before each test, as vitest restores every mock after one (vitest.config.ts,
 * restoreMocks):
 *
 *   beforeEach(() => { temporal = fakeTemporal(); });
 *   …the agent tells the call's workflow it ended…
 *   expect(temporal.readSignals()).toEqual([{ workflowId: "main:call-playground-5d1c…", … }]);
 */
import { HOSTS_BY_ENVIRONMENT } from "@xhire/common";
import { vi } from "vitest";
import { z } from "zod";

/** A signal the agent sent a workflow, starting it when no run was open. */
export type SentSignal = {
	/** The workflow's id, its deployment's prefix and all: main:call-playground-5d1c…. */
	workflowId: string;
	/** The signal's name: call-ended. */
	signal: string;
	/** The workflow's type, which starts it when no run is open: call-playground. */
	type: string;
	/** The signal's payload. */
	input: unknown;
};

/** Temporal's HTTP API, faked, and what the agent sent it. */
export type FakeTemporal = {
	/** The signals sent so far, oldest first. */
	readSignals(): SentSignal[];
};

/**
 * A signal-with-start's path under the namespace, its id and signal URL-encoded:
 *   /api/v1/namespaces/default/workflows/main%3Acall-playground-5d1c…/signal-with-start/call-ended
 */
const SIGNAL_WITH_START = /\/workflows\/([^/]+)\/signal-with-start\/([^/]+)$/u;

/** The slice of a signal-with-start's body the fake reads: the workflow's type and the payload. */
const SignalBodySchema = z.object({
	workflowType: z.object({ name: z.string() }),
	signalInput: z.array(z.unknown()),
});

/** What Temporal answers a signal that started a new run. */
const STARTED = { runId: "run", started: true };

/**
 * The signal a request to Temporal's HTTP API sends; null for any other request, which the fake
 * answers all the same:
 *   POST …/workflows/main%3Acall-playground-5d1c/signal-with-start/call-ended
 *   { workflowType: { name: "call-playground" }, signalInput: [{}] }
 *   → { workflowId: "main:call-playground-5d1c", signal: "call-ended", type: "call-playground", input: {} }
 */
function readSignal(url: string, body: string): SentSignal | null {
	const match = SIGNAL_WITH_START.exec(url);
	if (match === null) return null;
	const [, id, signal] = match;
	if (id === undefined || signal === undefined) return null;
	const parsed = SignalBodySchema.parse(JSON.parse(body));
	return {
		workflowId: decodeURIComponent(id),
		signal: decodeURIComponent(signal),
		type: parsed.workflowType.name,
		input: parsed.signalInput.at(0),
	};
}

/** Fakes Temporal's HTTP API for one test, with a JWT the agent's settings require. */
export function fakeTemporal(): FakeTemporal {
	const temporal = HOSTS_BY_ENVIRONMENT.development.temporal.http;
	const signals: SentSignal[] = [];
	const send = globalThis.fetch;
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = String(input);
		if (!url.startsWith(temporal)) return send(input, init);
		const signal = readSignal(url, String(init?.body));
		if (signal !== null) signals.push(signal);
		return Response.json(STARTED);
	});
	return { readSignals: () => [...signals] };
}
