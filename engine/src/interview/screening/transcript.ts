import { z } from "zod";

/**
 * Reading a call's transcript, as the agent archives it (agents/src/archive.ts), into what was said. Only
 * the two people's words are kept: never the tool calls between them, as finish-question holds the
 * interviewer's own verdict, and the evaluation is a second opinion on it
 * (docs/interview/screening/evaluation.md).
 */

/**
 * One item of LiveKit's chat history, as far as telling what was said goes. Loose, as LiveKit adds fields of
 * its own to every kind of item, and tool calls and handoffs have neither a role nor content.
 */
const ItemSchema = z.looseObject({
	type: z.string(),
	role: z.string().optional(),
	content: z.array(z.unknown()).optional(),
});

/** A call's archived history: session.history.toJSON(). */
const HistorySchema = z.looseObject({ items: z.array(ItemSchema) });

/** Who says what in the transcript Clef reads, by LiveKit's role. */
const SPEAKERS = new Map([
	["assistant", "Interviewer"],
	["user", "Candidate"],
]);

/**
 * One line of the call, or none for what nobody said: a tool call, a system message, or a turn that
 * holds no text:
 *
 *   { type: "message", role: "user", content: ["I built it."] } → "Candidate: I built it."
 *   { type: "message", role: "assistant", content: ["Why?"] }   → "Interviewer: Why?"
 *   { type: "function_call", name: "finish-question", … }       → none
 *   { type: "message", role: "user", content: [] }              → none
 */
function readLine(item: z.infer<typeof ItemSchema>): string[] {
	if (item.type !== "message" || item.role === undefined) return [];
	const speaker = SPEAKERS.get(item.role);
	if (speaker === undefined) return [];
	const text = (item.content ?? [])
		.filter((part) => typeof part === "string")
		.join(" ")
		.trim();
	if (text === "") return [];
	return [`${speaker}: ${text}`];
}

/** What was said on a call, line by line, from its archived history's JSON. */
export function readTranscript(json: string): string[] {
	return HistorySchema.parse(JSON.parse(json)).items.flatMap(readLine);
}
