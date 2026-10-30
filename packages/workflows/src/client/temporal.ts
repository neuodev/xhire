import { z } from "zod";

import { TASK_QUEUE, TEMPORAL_NAMESPACE } from "@/temporal";

/**
 * Where Temporal's HTTP API is (https://temporal.xhire.net, or http://localhost:7243 locally),
 * and the JWT the server requires on every call (scripts/src/temporal-token.ts).
 */
export type Connection = { url: string; apiKey: string };

/** "started" when the signal started a new run, "signalled" when a run was already open. */
export type SignalResult = "started" | "signalled";

/** A signal to a workflow, with what starts it when no run is open. */
export type SignalWithStart = {
	type: string;
	id: string;
	args: readonly unknown[];
	signal: string;
	input: unknown;
};

/** How long a call to Temporal may take, in ms. */
const TIMEOUT_MS = 10_000;

/** What Temporal answers when the workflow has no open run. */
const HTTP_NOT_FOUND = 404;

/**
 * The slice of signalWithStart's answer read: `started` is there, and true, only when a new
 * run began.
 */
const SignalAnswerSchema = z.object({ runId: z.string(), started: z.boolean().optional() });

/**
 * The slice of a history event read. Temporal's JSON writes 64-bit ids as strings ("12") and
 * leaves out what is empty.
 */
const HistoryEventSchema = z.object({
	/** The run's first event; `continuedExecutionRunId` is the run it continued as new from. */
	workflowExecutionStartedEventAttributes: z
		.object({ continuedExecutionRunId: z.string().optional() })
		.optional(),
	/** An activity scheduled, by the workflow task whose completion is the given event. */
	activityTaskScheduledEventAttributes: z
		.object({
			activityType: z.object({ name: z.string() }),
			workflowTaskCompletedEventId: z.string(),
		})
		.optional(),
});

export type HistoryEvent = z.infer<typeof HistoryEventSchema>;

/** One page of a run's history; the last has no `nextPageToken`. */
const HistoryPageSchema = z.object({
	history: z.object({ events: z.array(HistoryEventSchema).default([]) }).default({ events: [] }),
	nextPageToken: z.string().optional(),
});

/** A call to Temporal: a GET, or a POST of the body as JSON. */
type Call = { method: "GET" } | { method: "POST"; body: object };

/** The slice of a reset's answer read: the run it started. */
const ResetAnswerSchema = z.object({ runId: z.string() });

/**
 * Every interaction between our backend and the Temporal server, over its HTTP API (the
 * frontend's port 7243, the gRPC API's HTTP twin). Web runs on Workers, which cannot hold the
 * gRPC connection the official client needs, so this calls the API with plain fetch.
 *
 * Arguments go as plain JSON ("payload shorthand"): the server stores each as a json/plain
 * payload, which the engine's worker decodes as it is.
 */
export class Temporal {
	constructor(private readonly connection: Connection) {}

	/**
	 * Sends the signal to the workflow with this id, starting it with `args` first when no run
	 * is open: signalWithStart, the only way our workflows are reached from outside.
	 */
	async signalWithStart({ type, id, args, signal, input }: SignalWithStart): Promise<SignalResult> {
		const path = `workflows/${encodeURIComponent(id)}/signal-with-start/${encodeURIComponent(signal)}`;
		const answer = await this.call(path, {
			method: "POST",
			body: {
				workflowType: { name: type },
				taskQueue: { name: TASK_QUEUE },
				input: args,
				signalInput: [input],
			},
		});
		const { started } = SignalAnswerSchema.parse(answer);
		return started === true ? "started" : "signalled";
	}

	/**
	 * Ends the workflow's open run at once, wherever it stands: no cleanup runs in it, and an
	 * activity under way is abandoned. Development's tools only (web/src/server/inspect.ts);
	 * the product reaches workflows through signalWithStart alone. "not-running" when no run is
	 * open, which Temporal answers with a 404: there was nothing to end.
	 */
	async terminate({
		id,
		reason,
	}: {
		id: string;
		reason: string;
	}): Promise<"terminated" | "not-running"> {
		const path = `workflows/${encodeURIComponent(id)}/terminate`;
		const call: Call = { method: "POST", body: { reason } };
		const response = await this.request(path, call);
		if (response.status === HTTP_NOT_FOUND) return "not-running";
		await answer({ path, call, response });
		return "terminated";
	}

	/** Every event of one run, oldest first; `runId` null reads the latest. Development's tools only. */
	async history({
		id,
		runId,
		pageToken,
	}: {
		id: string;
		runId: string | null;
		pageToken?: string;
	}): Promise<HistoryEvent[]> {
		/** { runId: "7f3…", pageToken: "CAE…" } → ?execution.runId=7f3…&nextPageToken=CAE… */
		const query = new URLSearchParams([
			...(runId === null ? [] : [["execution.runId", runId]]),
			...(pageToken === undefined ? [] : [["nextPageToken", pageToken]]),
		]);
		const path = `workflows/${encodeURIComponent(id)}/history?${query}`;
		const { history, nextPageToken } = HistoryPageSchema.parse(
			await this.call(path, { method: "GET" }),
		);
		/** The last page has no token, or an empty one. */
		if (!nextPageToken) return history.events;
		return [...history.events, ...(await this.history({ id, runId, pageToken: nextPageToken }))];
	}

	/**
	 * Takes a run back to the workflow task completed at `eventId`, as a new run, without sending
	 * the signals since again. Gives the new run's id. Development's tools only.
	 */
	async reset({
		id,
		runId,
		eventId,
		reason,
	}: {
		id: string;
		runId: string | null;
		eventId: string;
		reason: string;
	}): Promise<string> {
		const path = `workflows/${encodeURIComponent(id)}/reset`;
		const body = {
			workflowExecution: runId === null ? { workflowId: id } : { workflowId: id, runId },
			reason,
			workflowTaskFinishEventId: eventId,
			requestId: crypto.randomUUID(),
			resetReapplyExcludeTypes: ["RESET_REAPPLY_EXCLUDE_TYPE_SIGNAL"],
		};
		return ResetAnswerSchema.parse(await this.call(path, { method: "POST", body })).runId;
	}

	/** Calls a path under our namespace and returns the JSON answer; throws when it refuses. */
	private async call(path: string, call: Call): Promise<unknown> {
		return answer({ path, call, response: await this.request(path, call) });
	}

	/** Calls a path under our namespace with the JWT. */
	private async request(path: string, call: Call): Promise<Response> {
		const { url, apiKey } = this.connection;
		return fetch(`${url}/api/v1/namespaces/${TEMPORAL_NAMESPACE}/${path}`, {
			method: call.method,
			headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
			body: call.method === "POST" ? JSON.stringify(call.body) : undefined,
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
	}
}

/**
 * The JSON a response holds; throws with Temporal's own message when it refused:
 *   Temporal refused POST workflows/application-0b6f…/terminate (HTTP 403): {"code":7,…}
 */
async function answer({
	path,
	call,
	response,
}: {
	path: string;
	call: Call;
	response: Response;
}): Promise<unknown> {
	const text = await response.text();
	if (!response.ok)
		throw new Error(`Temporal refused ${call.method} ${path} (HTTP ${response.status}): ${text}`);
	return JSON.parse(text);
}
