import { describe, expect, it } from "vitest";

import { transcriptLines } from "@/components/dev/conversation";

/** A call's opening, as the agent archives LiveKit's chat history (agents/src/archive.ts). */
const TRANSCRIPT = {
	items: [
		{
			id: "item_1",
			type: "message",
			role: "assistant",
			content: ["Hi Sara, ready to start?"],
			interrupted: false,
			createdAt: 1793457492733,
		},
		{ id: "item_2", type: "message", role: "user", content: ["Yes"], interrupted: false },
		{
			id: "item_3",
			type: "function_call",
			callId: "call_1",
			name: "start-question",
			args: '{"id":"7c1e"}',
		},
		{
			id: "item_4",
			type: "function_call_output",
			callId: "call_1",
			name: "start-question",
			output: "ok",
			isError: false,
		},
		{ id: "item_5", type: "agent_handoff", newAgentId: "screening" },
	],
};

describe("transcriptLines", () => {
	it("reads every line, in order, with the fields LiveKit adds beside them", () => {
		const lines = transcriptLines(TRANSCRIPT);
		expect(lines?.map(({ id, type }) => `${id} ${type}`)).toEqual([
			"item_1 message",
			"item_2 message",
			"item_3 function_call",
			"item_4 function_call_output",
			"item_5 agent_handoff",
		]);
		expect(lines?.at(0)).toMatchObject({
			role: "assistant",
			content: ["Hi Sara, ready to start?"],
		});
	});

	it("reads a call nobody has spoken in yet", () => {
		expect(transcriptLines({ items: [] })).toEqual([]);
	});

	it("is null for a file that is not a transcript", () => {
		expect(transcriptLines({ model: "claude-haiku-5-5", messages: [] })).toBeNull();
		expect(transcriptLines({ items: [{ type: "message" }] })).toBeNull();
		expect(transcriptLines("not json")).toBeNull();
	});
});
