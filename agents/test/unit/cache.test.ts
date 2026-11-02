import Anthropic from "@anthropic-ai/sdk";
import { llm } from "@livekit/agents";
import { describe, expect, it, vi } from "vitest";

import { CachedClaude, markConversationCached, markSystemCached } from "@/cache";
import { wrapContextNote } from "@/context";

const CACHED = { type: "ephemeral" };
const CLOCK = wrapContextNote("Clock: 6 of 15 minutes used, 9 left.");
const CLOCK_BLOCK = { type: "text", text: CLOCK } as const;
const TOOL_USE = { type: "tool_use", id: "call-1", name: "note", input: {} } as const;
const TOOL_RESULT = { type: "tool_result", tool_use_id: "call-1", content: "ok" } as const;

describe("markConversationCached", () => {
	it("caches up to the last block of a conversation with no clock", () => {
		expect(markConversationCached([{ role: "user", content: "hello" }])).toEqual([
			{ role: "user", content: [{ type: "text", text: "hello", cache_control: CACHED }] },
		]);
	});

	it("caches the candidate's words and leaves the clock after them", () => {
		const words = { type: "text", text: "hello" } as const;
		expect(markConversationCached([{ role: "user", content: [words, CLOCK_BLOCK] }])).toEqual([
			{ role: "user", content: [{ ...words, cache_control: CACHED }, CLOCK_BLOCK] },
		]);
	});

	it("caches a tool's result before the clock", () => {
		expect(markConversationCached([{ role: "user", content: [TOOL_RESULT, CLOCK_BLOCK] }])).toEqual(
			[{ role: "user", content: [{ ...TOOL_RESULT, cache_control: CACHED }, CLOCK_BLOCK] }],
		);
	});

	it("caches the turn before a clock that stands alone", () => {
		const messages: Anthropic.MessageParam[] = [
			{ role: "user", content: "hello" },
			{ role: "assistant", content: [TOOL_USE] },
			{ role: "user", content: CLOCK },
		];
		expect(markConversationCached(messages)).toEqual([
			{ role: "user", content: "hello" },
			{ role: "assistant", content: [{ ...TOOL_USE, cache_control: CACHED }] },
			{ role: "user", content: CLOCK },
		]);
	});

	it("marks only one point, however long the conversation", () => {
		const messages: Anthropic.MessageParam[] = [
			{ role: "user", content: "one" },
			{ role: "assistant", content: "two" },
			{ role: "user", content: "three" },
		];
		expect(JSON.stringify(markConversationCached(messages)).match(/cache_control/g)).toHaveLength(
			1,
		);
	});

	it("leaves alone what has nothing to cache", () => {
		expect(markConversationCached([])).toEqual([]);
		expect(markConversationCached([{ role: "user", content: [] }])).toEqual([
			{ role: "user", content: [] },
		]);
		expect(markConversationCached([{ role: "user", content: CLOCK }])).toEqual([
			{ role: "user", content: CLOCK },
		]);
	});

	it("does not change the messages it is given", () => {
		const messages: Anthropic.MessageParam[] = [{ role: "user", content: [CLOCK_BLOCK] }];
		markConversationCached(messages);
		expect(messages).toEqual([{ role: "user", content: [CLOCK_BLOCK] }]);
	});
});

describe("markSystemCached", () => {
	it("caches to the end of the system prompt", () => {
		const first = { type: "text", text: "one" } as const;
		const second = { type: "text", text: "two" } as const;
		expect(markSystemCached([first, second])).toEqual([
			first,
			{ ...second, cache_control: CACHED },
		]);
	});

	it("has nothing to cache without one", () => {
		expect(markSystemCached([])).toEqual([]);
	});
});

describe("CachedClaude", () => {
	it("sends Claude the system prompt and the conversation, each cached", async () => {
		const sent = vi.fn();
		const client = new Anthropic({
			apiKey: "key",
			maxRetries: 0,
			fetch: async (_url, init) => {
				if (typeof init?.body === "string") sent(JSON.parse(init.body));
				throw new Error("stop here");
			},
		});
		const claude = new CachedClaude({ model: "claude-sonnet-5-5", client });
		claude.on("error", () => {});
		const chatCtx = llm.ChatContext.empty();
		chatCtx.addMessage({ role: "system", content: "You interview." });
		chatCtx.addMessage({ role: "user", content: "hello" });
		chatCtx.addMessage({ role: "user", content: CLOCK });

		const stream = claude.chat({
			chatCtx,
			connOptions: { maxRetry: 0, retryIntervalMs: 0, timeoutMs: 1000 },
		});
		for await (const _ of stream);

		expect(sent.mock.lastCall?.at(0)).toMatchObject({
			system: [{ type: "text", text: "You interview.", cache_control: CACHED }],
			messages: [
				{
					role: "user",
					content: [
						{ type: "text", text: "hello", cache_control: CACHED },
						{ type: "text", text: CLOCK },
					],
				},
			],
		});
	});
});
