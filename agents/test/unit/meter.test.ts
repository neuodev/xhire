import { GenerateContentResponse } from "@google/genai";
import type { Tokens } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

import { meterClaude, meterOpenAi, meterSpeech } from "@/meter";

/** A line of Anthropic's streamed response. */
function formatClaudeLine(event: unknown): string {
	return `event: x\ndata: ${JSON.stringify(event)}\n\n`;
}

/** The start of a reply: 35 tokens at full price, 7 read from the cache, 3 into it, 1 written. */
const STARTED = formatClaudeLine({
	type: "message_start",
	message: {
		id: "msg_1",
		usage: {
			input_tokens: 35,
			output_tokens: 1,
			cache_creation_input_tokens: 3,
			cache_read_input_tokens: 7,
			service_tier: "standard",
		},
	},
});

/** The end of a reply: 400 tokens written in all. */
const FINISHED = formatClaudeLine({
	type: "message_delta",
	delta: {},
	usage: { output_tokens: 400 },
});

/** A response whose body sends these parts. */
function buildResponse(parts: readonly string[], fail = false): Response {
	const encoder = new TextEncoder();
	const body = new ReadableStream<Uint8Array>({
		start(controller) {
			for (const part of parts) controller.enqueue(encoder.encode(part));
			// Once what was sent has been read: an error drops whatever is still queued.
			if (fail) setTimeout(() => controller.error(new Error("connection lost")), 1);
			else controller.close();
		},
	});
	return new Response(body, { status: 200, headers: { "x-test": "kept" } });
}

/** Meters a response, and gives what it reported once its copy has been read. */
async function meterClaudeResponse(response: Response) {
	const report = vi.fn<(tokens: Tokens) => void>();
	const passed = meterClaude(response, report);
	await new Promise((resolve) => setTimeout(resolve, 5));
	return { report, passed };
}

describe("meterClaude", () => {
	it("reports what Anthropic says a request used, by how each token is billed", async () => {
		const { report } = await meterClaudeResponse(buildResponse([STARTED, FINISHED]));
		expect(report).toHaveBeenCalledOnce();
		expect(report).toHaveBeenCalledWith({
			inputTokens: 35,
			outputTokens: 400,
			cacheWriteTokens: 3,
			cacheReadTokens: 7,
		});
	});

	it("reports a request no one listens to any more, to its end", async () => {
		const report = vi.fn<(tokens: Tokens) => void>();
		const passed = meterClaude(buildResponse([STARTED, FINISHED]), report);
		await passed.body?.cancel();
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(report).toHaveBeenCalledWith(expect.objectContaining({ outputTokens: 400 }));
	});

	it("reads a line split across two chunks", async () => {
		const middle = Math.floor(STARTED.length / 2);
		const { report } = await meterClaudeResponse(
			buildResponse([STARTED.slice(0, middle), STARTED.slice(middle), FINISHED]),
		);
		expect(report).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 35 }));
	});

	it("reports what was billed when the connection breaks midway", async () => {
		const { report } = await meterClaudeResponse(buildResponse([STARTED], true));
		expect(report).toHaveBeenCalledWith(
			expect.objectContaining({ inputTokens: 35, outputTokens: 1 }),
		);
	});

	it("takes cache counts left out, or null, as none", async () => {
		const usage = { input_tokens: 5, output_tokens: 1, cache_read_input_tokens: null };
		const { report } = await meterClaudeResponse(
			buildResponse([formatClaudeLine({ type: "message_start", message: { usage } })]),
		);
		expect(report).toHaveBeenCalledWith({
			inputTokens: 5,
			outputTokens: 1,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
		});
	});

	it("reports nothing for a response with no usage", async () => {
		const notJson = "data: not json\n";
		const other = formatClaudeLine({ type: "content_block_delta", delta: { text: "hello" } });
		const lateDelta = FINISHED;
		const { report } = await meterClaudeResponse(buildResponse([notJson, other, lateDelta]));
		expect(report).not.toHaveBeenCalled();
	});

	it("hands the response on as it came", async () => {
		const { passed } = await meterClaudeResponse(buildResponse([STARTED]));
		expect(passed.status).toBe(200);
		expect(passed.headers.get("x-test")).toBe("kept");
		expect(await passed.text()).toBe(STARTED);
	});

	it("has nothing to read in a response with no body", async () => {
		const empty = new Response(null, { status: 204 });
		const { report, passed } = await meterClaudeResponse(empty);
		expect(passed).toBe(empty);
		expect(report).not.toHaveBeenCalled();
	});
});

describe("meterOpenAi", () => {
	/** A chunk of OpenAI's streamed chat completion, as one line. */
	function formatOpenAiLine(chunk: unknown): string {
		return `data: ${JSON.stringify(chunk)}\n\n`;
	}

	/** A chunk of the reply's text, with no usage. */
	const TEXT = formatOpenAiLine({ choices: [{ delta: { content: "Welcome" } }], usage: null });

	/** The last chunk: 20,000 prompt tokens, 18,000 read from the cache and 1,500 written, 200 out. */
	const USAGE = formatOpenAiLine({
		choices: [],
		usage: {
			prompt_tokens: 20_000,
			completion_tokens: 200,
			total_tokens: 20_200,
			prompt_tokens_details: { cached_tokens: 18_000, cache_write_tokens: 1_500 },
		},
	});

	/** Meters a response as OpenAI's, and gives what it reported once its copy has been read. */
	async function meterOpenAiParts(parts: readonly string[]) {
		const report = vi.fn<(tokens: Tokens) => void>();
		const passed = meterOpenAi(buildResponse(parts), report);
		await new Promise((resolve) => setTimeout(resolve, 5));
		return { report, passed };
	}

	it("reports the prompt split by how each part is billed", async () => {
		const { report } = await meterOpenAiParts([TEXT, USAGE, "data: [DONE]\n\n"]);
		expect(report).toHaveBeenCalledOnce();
		// 20,000 − 18,000 − 1,500 = 500 at full price
		expect(report).toHaveBeenCalledWith({
			inputTokens: 500,
			outputTokens: 200,
			cacheWriteTokens: 1_500,
			cacheReadTokens: 18_000,
		});
	});

	/** A chunk of Workers AI's stream, with the usage of that chunk alone, as it sends one with each. */
	function formatWorkersLine(prompt: number, completion: number): string {
		return formatOpenAiLine({
			choices: [{ delta: { content: "Hello" } }],
			usage: {
				prompt_tokens: prompt,
				completion_tokens: completion,
				prompt_tokens_details: { cached_tokens: 0 },
			},
		});
	}

	it("adds up Workers AI's usage per chunk, and does not count its total again at the end", async () => {
		const chunks = [
			formatWorkersLine(19, 0),
			...Array(5).fill(formatWorkersLine(0, 1)),
			formatWorkersLine(19, 5),
		];

		const { report } = await meterOpenAiParts(chunks);

		expect(report).toHaveBeenCalledWith({
			inputTokens: 19,
			outputTokens: 5,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
		});
	});

	it("counts what a Workers AI stream cut off midway sent", async () => {
		const { report } = await meterOpenAiParts([
			formatWorkersLine(5_242, 0),
			formatWorkersLine(0, 4),
			formatWorkersLine(0, 1),
		]);

		expect(report).toHaveBeenCalledWith(
			expect.objectContaining({ inputTokens: 5_242, outputTokens: 5 }),
		);
	});

	it("takes cache counts left out as none", async () => {
		const usage = { prompt_tokens: 40, completion_tokens: 3 };
		const { report } = await meterOpenAiParts([formatOpenAiLine({ choices: [], usage })]);
		expect(report).toHaveBeenCalledWith({
			inputTokens: 40,
			outputTokens: 3,
			cacheWriteTokens: 0,
			cacheReadTokens: 0,
		});
	});

	it("leaves no input, not less than none, when the cache counts outgrow the prompt", async () => {
		const usage = {
			prompt_tokens: 10,
			completion_tokens: 1,
			prompt_tokens_details: { cached_tokens: 8, cache_write_tokens: 5 },
		};
		const { report } = await meterOpenAiParts([formatOpenAiLine({ choices: [], usage })]);
		expect(report).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 0 }));
	});

	it("reports nothing for a stream cut off before its usage", async () => {
		const { report, passed } = await meterOpenAiParts([TEXT, "data: not json\n\n"]);
		expect(report).not.toHaveBeenCalled();
		expect(await passed.text()).toBe(`${TEXT}data: not json\n\n`);
	});
});

describe("meterSpeech", () => {
	/** One chunk of Google's answer, with what it says the request has used so far. */
	function buildSpeechChunk(usageMetadata?: {
		promptTokenCount?: number;
		candidatesTokenCount?: number;
	}): GenerateContentResponse {
		return Object.assign(new GenerateContentResponse(), { usageMetadata });
	}

	/** The chunks as a stream, which fails after them when told to. */
	async function* streamChunks(chunks: readonly GenerateContentResponse[], failure?: Error) {
		yield* chunks;
		if (failure !== undefined) throw failure;
	}

	const FIRST = { promptTokenCount: 28, candidatesTokenCount: 60 };
	const LAST = { promptTokenCount: 28, candidatesTokenCount: 147 };
	const REPORTED = { inputTokens: 28, cacheWriteTokens: 0, cacheReadTokens: 0 };

	it("hands on every chunk, and reports the last total once, at the end", async () => {
		const report = vi.fn<(tokens: Tokens) => void>();
		const chunks = [buildSpeechChunk(FIRST), buildSpeechChunk(LAST)];

		const passed = [];
		for await (const passing of meterSpeech(streamChunks(chunks), report)) {
			expect(report).not.toHaveBeenCalled();
			passed.push(passing);
		}

		expect(passed).toEqual(chunks);
		expect(report).toHaveBeenCalledOnce();
		expect(report).toHaveBeenCalledWith({ ...REPORTED, outputTokens: 147 });
	});

	it("reports what was spoken up to where the listener stopped", async () => {
		const report = vi.fn<(tokens: Tokens) => void>();

		for await (const _ of meterSpeech(
			streamChunks([buildSpeechChunk(FIRST), buildSpeechChunk(LAST)]),
			report,
		))
			break;

		expect(report).toHaveBeenCalledWith({ ...REPORTED, outputTokens: 60 });
	});

	it("reports what was spoken before the stream failed, and lets the failure through", async () => {
		const report = vi.fn<(tokens: Tokens) => void>();
		const failing = streamChunks([buildSpeechChunk(FIRST)], new Error("connection lost"));

		const read = async () => {
			for await (const _ of meterSpeech(failing, report));
		};

		await expect(read()).rejects.toThrow("connection lost");
		expect(report).toHaveBeenCalledWith({ ...REPORTED, outputTokens: 60 });
	});

	it("keeps the last total through a chunk that gives none", async () => {
		const report = vi.fn<(tokens: Tokens) => void>();
		const partial = buildSpeechChunk({ promptTokenCount: 28 });

		for await (const _ of meterSpeech(
			streamChunks([buildSpeechChunk(FIRST), buildSpeechChunk(), partial]),
			report,
		));

		expect(report).toHaveBeenCalledWith({ ...REPORTED, outputTokens: 60 });
	});

	it("reports nothing for a stream that said nothing of its usage", async () => {
		const report = vi.fn<(tokens: Tokens) => void>();

		for await (const _ of meterSpeech(streamChunks([buildSpeechChunk()]), report));

		expect(report).not.toHaveBeenCalled();
	});
});
