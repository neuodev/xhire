import type { MessageStreamEvent } from "@anthropic-ai/sdk/resources/messages";
import { asSessionId } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Draft, PUBLISH_EVERY_MS } from "@/agent/draft";
import { publish } from "@/clients/stream";

vi.mock("@/clients/stream", () => ({ publish: vi.fn(async () => undefined) }));

const sessionId = asSessionId("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** A piece of block `index`'s reply. */
function text(index: number, piece: string): MessageStreamEvent {
	return { type: "content_block_delta", index, delta: { type: "text_delta", text: piece } };
}

/** A piece of block `index`'s thinking. */
function thinking(index: number, piece: string): MessageStreamEvent {
	return {
		type: "content_block_delta",
		index,
		delta: { type: "thinking_delta", thinking: piece },
	};
}

/** Block `index` starting a call to `name`. */
function toolStart(index: number, name: string): MessageStreamEvent {
	return {
		type: "content_block_start",
		index,
		content_block: {
			type: "tool_use",
			id: "toolu_01",
			name,
			input: {},
			caller: { type: "direct" },
		},
	};
}

/** What was published, one batch per publish. */
function batches(): unknown[] {
	return vi.mocked(publish).mock.calls.map(([, messages]) => messages);
}

/** The draft of every message published, in order. */
function drafts(): string[] {
	return vi
		.mocked(publish)
		.mock.calls.flatMap(([, messages]) =>
			messages.flatMap((message) => ("draft" in message ? [message.draft] : [])),
		);
}

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
	vi.clearAllMocks();
});

describe("Draft", () => {
	it("publishes what Claude wrote in the last tenth of a second, pieces joined", async () => {
		const draft = new Draft(sessionId);

		draft.see(thinking(0, "List "));
		draft.see(thinking(0, "them."));
		draft.see(text(1, "You have "));
		draft.see(text(1, "three jobs"));
		expect(publish).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(PUBLISH_EVERY_MS);

		expect(publish).toHaveBeenCalledWith(sessionId, [
			{ kind: "delta", draft: expect.any(String), index: 0, block: "thinking", text: "List them." },
			{
				kind: "delta",
				draft: expect.any(String),
				index: 1,
				block: "text",
				text: "You have three jobs",
			},
		]);
	});

	it("shows a tool call as it starts, and nothing of what a page does not show", async () => {
		const draft = new Draft(sessionId);

		draft.see(toolStart(2, "list-jobs"));
		draft.see({
			type: "content_block_delta",
			index: 2,
			delta: { type: "input_json_delta", partial_json: "{}" },
		});
		draft.see(text(3, ""));
		draft.see({ type: "content_block_stop", index: 2 });
		draft.see({
			type: "content_block_start",
			index: 3,
			content_block: { type: "text", text: "", citations: null },
		});
		await draft.end();

		expect(batches()).toEqual([
			[{ kind: "tool", draft: expect.any(String), index: 2, tool: "list-jobs" }],
		]);
	});

	it("publishes the rest as it ends, after what came before, all under one draft", async () => {
		const draft = new Draft(sessionId);

		draft.see(text(0, "You have "));
		await vi.advanceTimersByTimeAsync(PUBLISH_EVERY_MS);
		draft.see(text(0, "three jobs"));
		await draft.end();

		expect(batches()).toMatchObject([[{ text: "You have " }], [{ text: "three jobs" }]]);
		expect(new Set(drafts()).size).toBe(1);
	});

	it("publishes nothing when nothing was written", async () => {
		await new Draft(sessionId).end();

		expect(publish).not.toHaveBeenCalled();
	});

	it("writes each attempt under a draft of its own", async () => {
		const first = new Draft(sessionId);
		const second = new Draft(sessionId);

		first.see(text(0, "You"));
		second.see(text(0, "You"));
		await Promise.all([first.end(), second.end()]);

		expect(new Set(drafts()).size).toBe(2);
	});
});
