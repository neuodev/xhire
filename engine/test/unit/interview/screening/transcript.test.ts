import { describe, expect, it } from "vitest";

import { readTranscript } from "@/interview/screening/transcript";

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
