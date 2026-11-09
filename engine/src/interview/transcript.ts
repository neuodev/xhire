import { safe } from "@xhire/common";
import { z } from "zod";

/**
 * Reading a call's transcript, as the agent archives it (agents/src/archive.ts), into what was said, for
 * either interview's evaluation. Only the two people's words are kept: never the tool calls between them, as
 * finish-question holds the interviewer's own verdict, and the evaluation is a second opinion on it
 * (docs/interview/screening/evaluation.md). One tool call is read, never kept: the technical interview's
 * handover, where its assessment review ends and its coding question starts
 * (docs/interview/technical/evaluation.md).
 */

/** The tool the technical interviewer ends the assessment review with, moving the call to the coding question. */
export const HANDOVER_TOOL = "end-assessment-review";

/**
 * One item of LiveKit's chat history, as far as telling what was said, and the handover, goes. Loose, as
 * LiveKit adds fields of its own to every kind of item; a tool's output has a name and an output, and
 * neither a role nor content.
 */
const ItemSchema = z.looseObject({
	type: z.string(),
	role: z.string().optional(),
	content: z.array(z.unknown()).optional(),
	name: z.string().optional(),
	output: z.string().optional(),
});

/** One item of the history. */
type Item = z.infer<typeof ItemSchema>;

/** A call's archived history: session.history.toJSON(). */
const HistorySchema = z.looseObject({ items: z.array(ItemSchema) });

/** What the handover tool answers once it ended the review, rather than refusing to. */
const EndedSchema = z.looseObject({ ended: z.literal(true) });

/** Who the candidate's lines are said by, in the transcript Clef reads. */
const CANDIDATE = "Candidate";

/** Who says what in the transcript Clef reads, by LiveKit's role. */
const SPEAKER_BY_ROLE = new Map([
	["assistant", "Interviewer"],
	["user", CANDIDATE],
]);

/** A call's lines, split at the handover: the review's, then the coding question's. */
export type Halves = {
	/** What was said before the handover, or all of it when the call holds none. */
	review: string[];
	/** What was said after the handover; none when the call holds none. */
	coding: string[];
	/** Whether the call holds the handover. */
	handover: boolean;
};

/**
 * One line of the call, or none for what nobody said: a tool call, a system message, or a turn that
 * holds no text:
 *
 *   { type: "message", role: "user", content: ["I built it."] } → "Candidate: I built it."
 *   { type: "message", role: "assistant", content: ["Why?"] }   → "Interviewer: Why?"
 *   { type: "function_call", name: "finish-question", … }       → none
 *   { type: "message", role: "user", content: [] }              → none
 */
function readLine(item: Item): string[] {
	if (item.type !== "message" || item.role === undefined) return [];
	const speaker = SPEAKER_BY_ROLE.get(item.role);
	if (speaker === undefined) return [];
	const text = (item.content ?? [])
		.filter((part) => typeof part === "string")
		.join(" ")
		.trim();
	if (text === "") return [];
	return [`${speaker}: ${text}`];
}

/** Every item of a call's archived history, from its JSON. */
function readItems(json: string): Item[] {
	return HistorySchema.parse(JSON.parse(json)).items;
}

/**
 * Whether the item is the handover done: the tool's output saying it ended the review. Its call, an output
 * that refused, and one that is not JSON are not:
 *
 *   { type: "function_call_output", name: "end-assessment-review", output: '{"ended":true}' }    → true
 *   { type: "function_call_output", name: "end-assessment-review", output: '{"refused":"…"}' }   → false
 *   { type: "function_call", name: "end-assessment-review", … }                                → false
 */
function isHandover(item: Item): boolean {
	const output = item.output;
	if (item.type !== "function_call_output" || item.name !== HANDOVER_TOOL) return false;
	if (output === undefined) return false;
	const parsed = safe(() => JSON.parse(output));
	if (parsed.errored()) return false;
	return EndedSchema.safeParse(parsed.unwrap()).success;
}

/**
 * Whether the candidate said the line, as readTranscript writes it:
 *
 *   "Candidate: It refills." → true;  "Interviewer: Why?" → false
 */
export function isCandidateLine(line: string): boolean {
	return line.startsWith(`${CANDIDATE}: `);
}

/** What was said on a call, line by line, from its archived history's JSON. */
export function readTranscript(json: string): string[] {
	return readItems(json).flatMap(readLine);
}

/**
 * What was said on a call, split at its first handover, from its archived history's JSON:
 *
 *   "Why a token bucket?", handover, "Here is the question."
 *   → { review: ["Interviewer: Why a token bucket?"], coding: ["Interviewer: Here is the question."],
 *       handover: true }
 *   no handover → { review: every line, coding: [], handover: false }
 */
export function splitAtHandover(json: string): Halves {
	const items = readItems(json);
	const at = items.findIndex(isHandover);
	if (at === -1) return { review: items.flatMap(readLine), coding: [], handover: false };
	return {
		review: items.slice(0, at).flatMap(readLine),
		coding: items.slice(at + 1).flatMap(readLine),
		handover: true,
	};
}

/**
 * Every call's lines in the two halves, call by call, at the first call that holds the handover: the calls
 * before it are the review's, it gives each half its own part, and every line of the calls after it is the
 * coding question's, as a rejoined call goes on where it stood. With no handover, every call is the review's:
 *
 *   call 1 no handover, call 2 handover after its 3rd of 5 lines, call 3 no handover
 *   → review [call 1, lines 1–3 of call 2];  coding [lines 4–5 of call 2, call 3]
 *   no handover → review [every call];  coding []
 */
export function splitCalls(calls: readonly Halves[]): { review: string[][]; coding: string[][] } {
	const at = calls.findIndex((call) => call.handover);
	if (at === -1) return { review: calls.map((call) => call.review), coding: [] };
	return {
		review: calls.slice(0, at + 1).map((call) => call.review),
		coding: calls
			.slice(at)
			.map((call, index) => (index === 0 ? call.coding : [...call.review, ...call.coding])),
	};
}
