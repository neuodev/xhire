import type { Deployment } from "@xhire/common";
import { z } from "zod";

import { buildDeploymentWorkflowId, TASK_QUEUE, TEMPORAL_NAMESPACE } from "@/temporal";

/**
 * Where Temporal's HTTP API is (https://temporal.xhire.net, or http://localhost:7243 locally),
 * the JWT the server requires on every call (scripts/src/temporal/token.ts), and the deployment
 * whose workflows are reached: a preview client reaches only preview's (buildDeploymentWorkflowId).
 */
export type Connection = { url: string; apiKey: string; deployment: Deployment };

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

const TIMEOUT_MS = 10_000;

/**
 * The slice of signalWithStart's answer read: `started` is there, and true, only when a new
 * run began.
 */
const SignalAnswerSchema = z.object({ runId: z.string(), started: z.boolean().optional() });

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
	 * Sends the signal to the workflow with this id on the connection's deployment, starting it
	 * with `args` first when no run is open: signalWithStart, the only way our workflows are reached
	 * from outside.
	 *   preview, application-0b6f2c9e-… → workflows/preview%3Aapplication-0b6f2c9e-…/…
	 */
	async signalWithStart({ type, id, args, signal, input }: SignalWithStart): Promise<SignalResult> {
		const path = `workflows/${this.workflowPath(id)}/signal-with-start/${encodeURIComponent(signal)}`;
		const answer = await this.post(path, {
			workflowType: { name: type },
			taskQueue: { name: TASK_QUEUE },
			input: args,
			signalInput: [input],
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
		const path = `workflows/${this.workflowPath(id)}/terminate`;
		const response = await this.request(path, { reason });
		if (response.status === HTTP_NOT_FOUND) return "not-running";
		await answer(path, response);
		return "terminated";
	}

	/**
	 * The workflow's id on the connection's deployment (buildDeploymentWorkflowId), as a path segment:
	 *   main,    application-0b6f… → main%3Aapplication-0b6f…
	 *   preview, application-0b6f… → preview%3Aapplication-0b6f…
	 */
	private workflowPath(id: string): string {
		return encodeURIComponent(buildDeploymentWorkflowId(this.connection.deployment, id));
	}

	/**
	 * Posts to a path under our namespace and returns the JSON answer; throws with Temporal's
	 * own message when it refuses.
	 */
	private async post(path: string, body: object): Promise<unknown> {
		return answer(path, await this.request(path, body));
	}

	/** Posts the body as JSON to a path under our namespace, with the JWT. */
	private async request(path: string, body: object): Promise<Response> {
		const { url, apiKey } = this.connection;
		return fetch(`${url}/api/v1/namespaces/${TEMPORAL_NAMESPACE}/${path}`, {
			method: "POST",
			headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
	}
}

/** What Temporal answers when the workflow has no open run. */
const HTTP_NOT_FOUND = 404;

/** The JSON a response holds; throws with Temporal's own message when it refused. */
async function answer(path: string, response: Response): Promise<unknown> {
	const text = await response.text();
	if (!response.ok)
		throw new Error(`Temporal refused POST ${path} (HTTP ${response.status}): ${text}`);
	return JSON.parse(text);
}
