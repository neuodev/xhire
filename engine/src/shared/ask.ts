/** Asking Claude for an answer checked against its rules, as every activity that asks does. */
import type { Message } from "@anthropic-ai/sdk/resources/messages";
import { heartbeat } from "@temporalio/activity";

import { type ClaudeRequest, type RequestSubject, sendToClaude } from "@/clients/anthropic";
import { putJson } from "@/clients/r2";
import type { Asked, CheckedAnswer } from "@/shared/attempts";

/**
 * Keeps the whole request in the bucket, then sends it as config.anthropic's mode says
 * (clients/anthropic.ts):
 *
 *   direct → { kind: "answered", checked }
 *   batch  → { kind: "batched", batchId }, for the workflow to collect
 */
export async function storeRequestAndAsk<A>({
	id,
	request,
	requestKey,
	check,
}: {
	/** Names the request in its batch: the interview a plan is for, the application a summary is. */
	id: RequestSubject;
	/** The request, as sent. */
	request: ClaudeRequest;
	/** Where to keep it: …/prompts/plan/attempt-2.json. */
	requestKey: string;
	/** Reads Claude's message and finds the rules its answer breaks. */
	check: (message: Message) => CheckedAnswer<A>;
}): Promise<Asked<A>> {
	/** Kept before it is sent, so a request Claude refuses is kept as well. */
	await putJson({ key: requestKey, value: request });

	/** Each event Claude streams is a heartbeat, so a slow answer runs on and a stalled one stops. */
	const sent = await sendToClaude({ id, request, see: () => heartbeat() });
	if (sent.kind === "batched") return sent;
	return { kind: "answered", checked: check(sent.message) };
}
