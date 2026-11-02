import type { Tokens } from "@xhire/common";
import { describe, expect, it, vi } from "vitest";

import { meterClaude } from "@/meter";

/** A line of Anthropic's streamed response. */
function data(event: unknown): string {
	return `event: x\ndata: ${JSON.stringify(event)}\n\n`;
}

/** The start of a reply: 35 tokens at full price, 7 read from the cache, 3 into it, 1 written. */
const STARTED = data({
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
const FINISHED = data({ type: "message_delta", delta: {}, usage: { output_tokens: 400 } });

/** A response whose body sends these parts. */
function responseOf(parts: readonly string[], fail = false): Response {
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
async function metered(response: Response) {
	const report = vi.fn<(tokens: Tokens) => void>();
	const passed = meterClaude(response, report);
	await new Promise((resolve) => setTimeout(resolve, 5));
	return { report, passed };
}

describe("meterClaude", () => {
	it("reports what Anthropic says a request used, by how each token is billed", async () => {
		const { report } = await metered(responseOf([STARTED, FINISHED]));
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
		const passed = meterClaude(responseOf([STARTED, FINISHED]), report);
		await passed.body?.cancel();
		await new Promise((resolve) => setTimeout(resolve, 5));
		expect(report).toHaveBeenCalledWith(expect.objectContaining({ outputTokens: 400 }));
	});

	it("reads a line split across two chunks", async () => {
		const middle = Math.floor(STARTED.length / 2);
		const { report } = await metered(
			responseOf([STARTED.slice(0, middle), STARTED.slice(middle), FINISHED]),
		);
		expect(report).toHaveBeenCalledWith(expect.objectContaining({ inputTokens: 35 }));
	});

	it("reports what was billed when the connection breaks midway", async () => {
		const { report } = await metered(responseOf([STARTED], true));
		expect(report).toHaveBeenCalledWith(
			expect.objectContaining({ inputTokens: 35, outputTokens: 1 }),
		);
	});

	it("takes cache counts left out, or null, as none", async () => {
		const usage = { input_tokens: 5, output_tokens: 1, cache_read_input_tokens: null };
		const { report } = await metered(
			responseOf([data({ type: "message_start", message: { usage } })]),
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
		const other = data({ type: "content_block_delta", delta: { text: "hello" } });
		const lateDelta = FINISHED;
		const { report } = await metered(responseOf([notJson, other, lateDelta]));
		expect(report).not.toHaveBeenCalled();
	});

	it("hands the response on as it came", async () => {
		const { passed } = await metered(responseOf([STARTED]));
		expect(passed.status).toBe(200);
		expect(passed.headers.get("x-test")).toBe("kept");
		expect(await passed.text()).toBe(STARTED);
	});

	it("has nothing to read in a response with no body", async () => {
		const empty = new Response(null, { status: 204 });
		const { report, passed } = await metered(empty);
		expect(passed).toBe(empty);
		expect(report).not.toHaveBeenCalled();
	});
});
