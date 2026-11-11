import type { llm } from "@livekit/agents";

/**
 * The conversation as the model may be sent it: a copy without the tool calls that have no result.
 * A candidate who speaks while a tool runs interrupts the turn, and LiveKit keeps the call in the
 * conversation but never adds its result; Anthropic then refuses every later request (400: "tool_use
 * ids were found without tool_result blocks immediately after"), and the call ends. The tool may
 * have run all the same (a note kept): the model is only not told.
 *
 *   …, assistant: note (call_1), user: "let's skip it"   → …, user: "let's skip it"
 *   …, assistant: note (call_1), tool: call_1 → saved    → as it was
 */
export function dropUnansweredCalls(conversation: llm.ChatContext): llm.ChatContext {
	const answered = new Set(
		conversation.items.flatMap((item) =>
			item.type === "function_call_output" ? [item.callId] : [],
		),
	);
	const kept = conversation.copy();
	kept.items = kept.items.filter(
		(item) => item.type !== "function_call" || answered.has(item.callId),
	);
	return kept;
}

/**
 * The tag our own context is wrapped in (Plan.readContext, in tasks/index.ts). It is added after the
 * conversation, where Anthropic takes only the user's and the assistant's turns, so it lands in
 * the user's turn: the tag is how the model tells our words from theirs, as each task's
 * instructions say.
 */
export const CONTEXT_TAG = "xhire-context";

/**
 * The tag the candidate's code is wrapped in inside our context (interview/code.ts), so the model
 * tells their work from our words: what is inside it is the candidate's, never Xhire's.
 */
export const CODE_TAG = "candidate-code";

/**
 * Our context as the model reads it, in the user's turn:
 *
 *   wrapContextNote("Clock: 6 of 15 minutes used, 9 left.")
 *   → "<xhire-context>Clock: 6 of 15 minutes used, 9 left.</xhire-context>"
 */
export function wrapContextNote(text: string): string {
	return `<${CONTEXT_TAG}>${text}</${CONTEXT_TAG}>`;
}
