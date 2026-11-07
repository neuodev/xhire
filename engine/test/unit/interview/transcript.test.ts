import { describe, expect, it } from "vitest";

import { type Halves, readTranscript, splitAtHandover, splitCalls } from "@/interview/transcript";

/** A history's JSON, as the agent archives it. */
function history(items: unknown[]): string {
	return JSON.stringify({ items });
}

describe("readTranscript", () => {
	it("reads what each person said, in order, whatever else LiveKit keeps with it", () => {
		const lines = readTranscript(
			history([
				{ id: "1", type: "message", role: "assistant", content: ["Why Kafka?"], createdAt: 1 },
				{ id: "2", type: "message", role: "user", content: ["It kept up."], interrupted: false },
			]),
		);

		expect(lines).toEqual(["Interviewer: Why Kafka?", "Candidate: It kept up."]);
	});

	it("leaves out the tool calls, which hold the interviewer's verdict", () => {
		const lines = readTranscript(
			history([
				{ type: "function_call", name: "finish-question", args: '{"recap":"Weak answer."}' },
				{ type: "function_call_output", name: "finish-question", output: "{}" },
				{ type: "agent_handoff", newAgentId: "a" },
			]),
		);

		expect(lines).toEqual([]);
	});

	it("leaves out system messages, and turns with no text", () => {
		const lines = readTranscript(
			history([
				{ type: "message", role: "system", content: ["You are…"] },
				{ type: "message", role: "developer", content: ["Open the call."] },
				{ type: "message", role: "user", content: [] },
				{ type: "message", role: "user", content: ["   "] },
				{ type: "message", content: ["Nobody's."] },
				{ type: "message", role: "user" },
			]),
		);

		expect(lines).toEqual([]);
	});

	it("joins the text of a turn, leaving out what is not text", () => {
		const lines = readTranscript(
			history([
				{
					type: "message",
					role: "user",
					content: ["First,", { type: "image_content" }, "second."],
				},
			]),
		);

		expect(lines).toEqual(["Candidate: First, second."]);
	});

	it("keeps Arabic as it was said", () => {
		const lines = readTranscript(history([{ type: "message", role: "user", content: ["عملت"] }]));

		expect(lines).toEqual(["Candidate: عملت"]);
	});

	it("fails on a file that is not a history, rather than reading as a silent call", () => {
		expect(() => readTranscript(JSON.stringify({ messages: [] }))).toThrow();
	});
});

/** A turn of `role`, saying `text`. */
function said(role: string, text: string) {
	return { type: "message", role, content: [text] };
}

/** The handover tool's call, and its output, as LiveKit archives them. */
function handover(output: string) {
	return [
		{ type: "function_call", name: "end-assessment-review", callId: "c1", arguments: "{}" },
		{
			type: "function_call_output",
			name: "end-assessment-review",
			callId: "c1",
			output,
			isError: false,
		},
	];
}

describe("splitAtHandover", () => {
	it("splits what was said where the review ended", () => {
		const halves = splitAtHandover(
			history([
				said("assistant", "Why a token bucket?"),
				...handover('{"ended":true}'),
				said("assistant", "Here is the question."),
			]),
		);

		expect(halves).toEqual({
			review: ["Interviewer: Why a token bucket?"],
			coding: ["Interviewer: Here is the question."],
			handover: true,
		});
	});

	it("keeps a call with no handover whole, as the review's", () => {
		const halves = splitAtHandover(history([said("user", "It refills.")]));

		expect(halves).toEqual({ review: ["Candidate: It refills."], coding: [], handover: false });
	});

	it("reads no handover in a refusal, an output that is not JSON, or another tool's output", () => {
		const halves = splitAtHandover(
			history([
				...handover('{"refused":"2 questions are not done or skipped."}'),
				...handover("ended"),
				{ type: "function_call_output", name: "end-assessment-review", callId: "c2" },
				{ type: "function_call_output", name: "note", callId: "c3", output: '{"ended":true}' },
				said("user", "Still the review."),
			]),
		);

		expect(halves).toEqual({
			review: ["Candidate: Still the review."],
			coding: [],
			handover: false,
		});
	});
});

/** A call with no handover, all of it the review's. */
function call(review: string[]): Halves {
	return { review, coding: [], handover: false };
}

/** A call that holds the handover, split there. */
function handedOver(review: string[], coding: string[]): Halves {
	return { review, coding, handover: true };
}

describe("splitCalls", () => {
	it("gives the calls before the handover to the review, and every line after it to the coding question", () => {
		const halves = splitCalls([
			call(["a"]),
			handedOver(["b", "c", "d"], ["e", "f"]),
			call(["g"]),
			handedOver(["h"], ["i"]),
		]);

		expect(halves).toEqual({
			review: [["a"], ["b", "c", "d"]],
			coding: [["e", "f"], ["g"], ["h", "i"]],
		});
	});

	it("gives every call to the review with no handover", () => {
		expect(splitCalls([call(["a"]), call(["b"])])).toEqual({ review: [["a"], ["b"]], coding: [] });
	});

	it("gives the coding question a call that handed over with nothing said after", () => {
		expect(splitCalls([handedOver(["a"], [])])).toEqual({ review: [["a"]], coding: [[]] });
	});
});
