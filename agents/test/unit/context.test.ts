import { llm } from "@livekit/agents";
import { describe, expect, it } from "vitest";

import { CONTEXT_TAG, dropUnansweredCalls, wrapContextNote } from "@/context";

it("wraps our words in the context tag", () => {
	expect(wrapContextNote("Clock: 6 of 15 minutes used, 9 left.")).toBe(
		"<xhire-context>Clock: 6 of 15 minutes used, 9 left.</xhire-context>",
	);
});

it("names the tag the tasks' instructions tell the model about", () => {
	expect(CONTEXT_TAG).toBe("xhire-context");
});

describe("dropUnansweredCalls", () => {
	/**
	 * A call as one went on 2026-11-10: a note answered, then a note the candidate cut off by
	 * speaking, which LiveKit kept with no result.
	 */
	function buildInterruptedConversation(): llm.ChatContext {
		const conversation = llm.ChatContext.empty();
		conversation.insert([
			llm.FunctionCall.create({ callId: "call-1", name: "note", args: "{}" }),
			new llm.FunctionCallOutput({ callId: "call-1", output: "{}", isError: false }),
			llm.FunctionCall.create({ callId: "call-2", name: "note", args: "{}" }),
		]);
		conversation.addMessage({ role: "user", content: "let's skip it" });
		return conversation;
	}

	/** Each item, in short: its type, and the call it is of. */
	function summarizeItems(conversation: llm.ChatContext) {
		return conversation.items.map((item) => {
			if (item.type === "message") return [item.type, item.textContent];
			if (item.type === "function_call" || item.type === "function_call_output")
				return [item.type, item.callId];
			return [item.type];
		});
	}

	it("drops a tool call with no result, keeping the ones answered and everything else", () => {
		expect(summarizeItems(dropUnansweredCalls(buildInterruptedConversation()))).toEqual([
			["function_call", "call-1"],
			["function_call_output", "call-1"],
			["message", "let's skip it"],
		]);
	});

	it("changes a copy, leaving the session's own conversation as it was", () => {
		const conversation = buildInterruptedConversation();

		dropUnansweredCalls(conversation);

		expect(conversation.items).toHaveLength(4);
	});
});
