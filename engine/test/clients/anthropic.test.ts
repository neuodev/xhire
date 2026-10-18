import { ApplicationFailure } from "@temporalio/activity";
import { streamedAnswer } from "@test/claude";
import { check, safe, safePromise } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
	answerOf,
	ask,
	type ClaudeRequest,
	outputFormat,
	received,
	send,
	streamed,
	submit,
} from "@/clients/anthropic";

/** A small ARQ schema: a recap, the answer, a check. */
const AnswerSchema = z.strictObject({
	recap: z.string().describe("The job, in your own words."),
	question: z.string(),
	checks: z.strictObject({ open: check("Is the question open-ended?") }),
});

const answer = {
	recap: "A backend role on payments.",
	question: "How did you design the ledger?",
	checks: { open: { rationale: "It asks how.", isSatisfied: true } },
};

const request: ClaudeRequest = {
	model: "claude-sonnet-5-5",
	max_tokens: 16_000,
	messages: [{ role: "user", content: "Plan the interview." }],
	output_config: { format: outputFormat(AnswerSchema) },
};

/** A message as the Messages API returns it, answering `text`. */
function message(text: string, overrides: object = {}) {
	return {
		id: "msg_1",
		type: "message",
		role: "assistant",
		model: "claude-sonnet-5-5",
		content: [{ type: "text", text }],
		stop_reason: "end_turn",
		stop_sequence: null,
		stop_details: null,
		usage: {
			input_tokens: 9_000,
			output_tokens: 3_000,
			cache_creation_input_tokens: 2_000,
			cache_read_input_tokens: null,
		},
		...overrides,
	};
}

/** A batch as the Batches API returns it, `processing_status` as given. */
function batch(status: "in_progress" | "ended") {
	return {
		id: "msgbatch_1",
		type: "message_batch",
		processing_status: status,
		results_url:
			status === "ended"
				? "https://api.anthropic.com/v1/messages/batches/msgbatch_1/results"
				: null,
	};
}

/** Stands in for the API: each request answered by the first route whose method and path match. */
function serve(routes: { method: string; path: string; response: () => Response }[]) {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = new URL(String(input));
		const method = init?.method ?? "GET";
		const route = routes.find((route) => route.method === method && route.path === url.pathname);
		if (!route) throw new Error(`Unexpected ${method} ${url.pathname}`);
		return route.response();
	});
}

/** A batch's results file: one JSON line per request. */
function results(...lines: object[]): Response {
	return new Response(lines.map((line) => JSON.stringify(line)).join("\n"));
}

/** Runs the promise and returns the Temporal failure it rejects with. */
async function failureOf(promise: Promise<unknown>): Promise<ApplicationFailure> {
	const error = (await safePromise(promise)).error();
	if (!(error instanceof ApplicationFailure)) throw new Error(`Expected a failure, got ${error}`);
	return error;
}

beforeEach(() => {
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
	vi.stubEnv("ANTHROPIC_MODE", "batch");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("outputFormat", () => {
	it("asks for JSON in the schema, its fields in the order the schema asks them", () => {
		const format = outputFormat(AnswerSchema);

		expect(format.type).toBe("json_schema");
		expect(Object.keys(format.schema.properties ?? {})).toEqual(["recap", "question", "checks"]);
		expect(format.schema.additionalProperties).toBe(false);
		expect(JSON.stringify(format)).toContain("Is the question open-ended?");
	});
});

describe("ask", () => {
	it("posts the request to the Messages API with the key, and returns the message", async () => {
		const fetch = serve([
			{
				method: "POST",
				path: "/v1/messages",
				response: () => Response.json(message(JSON.stringify(answer))),
			},
		]);

		const answered = await ask(request);

		expect(answered.id).toBe("msg_1");
		const [, init] = fetch.mock.calls.at(0) ?? [];
		expect(new Headers(init?.headers).get("x-api-key")).toBe("anthropic-key");
		expect(JSON.parse(String(init?.body))).toEqual(request);
	});

	it("fails for good on a request the API rejects, and passes a rate limit to the retry policy", async () => {
		serve([
			{
				method: "POST",
				path: "/v1/messages",
				response: () => Response.json({ error: { message: "bad" } }, { status: 400 }),
			},
		]);
		const rejected = await failureOf(ask(request));
		expect(rejected.type).toBe("ClaudeRequestRejected");
		expect(rejected.nonRetryable).toBe(true);

		vi.restoreAllMocks();
		serve([
			{
				method: "POST",
				path: "/v1/messages",
				response: () => Response.json({ error: { message: "slow down" } }, { status: 429 }),
			},
		]);
		const limited = (await safePromise(ask(request))).error();
		expect(limited).toBeInstanceOf(Error);
		expect(limited).not.toBeInstanceOf(ApplicationFailure);
	});
});

describe("streamed", () => {
	it("hands over each event as Claude writes, and returns the whole message", async () => {
		const fetch = serve([
			{
				method: "POST",
				path: "/v1/messages",
				response: () =>
					streamedAnswer(
						{
							content: [{ type: "text", text: "Hello there" }],
							stop_reason: "end_turn",
							usage: {
								input_tokens: 10,
								output_tokens: 2,
								cache_creation_input_tokens: null,
								cache_read_input_tokens: null,
							},
						},
						{ 0: ["Hello", " there"] },
					),
			},
		]);
		const seen: string[] = [];

		const message = await streamed(request, (event) => seen.push(event.type));

		expect(message.content).toMatchObject([{ type: "text", text: "Hello there" }]);
		expect(message.stop_reason).toBe("end_turn");
		expect(seen.filter((type) => type === "content_block_delta")).toHaveLength(2);
		const [, init] = fetch.mock.calls.at(0) ?? [];
		expect(JSON.parse(String(init?.body))).toMatchObject({ stream: true });
	});

	it("fails for good on a request the API rejects", async () => {
		serve([
			{
				method: "POST",
				path: "/v1/messages",
				response: () => Response.json({ error: { message: "bad" } }, { status: 400 }),
			},
		]);

		expect((await failureOf(streamed(request, () => undefined))).type).toBe(
			"ClaudeRequestRejected",
		);
	});
});

describe("submit", () => {
	it("puts the request in a batch of its own, named by the id, and returns the batch", async () => {
		const fetch = serve([
			{
				method: "POST",
				path: "/v1/messages/batches",
				response: () => Response.json(batch("in_progress")),
			},
		]);

		expect(await submit({ id: "0b6f", request })).toBe("msgbatch_1");
		const [, init] = fetch.mock.calls.at(0) ?? [];
		expect(JSON.parse(String(init?.body))).toEqual({
			requests: [{ custom_id: "0b6f", params: request }],
		});
	});
});

describe("send", () => {
	it("batches the request when the mode is batch", async () => {
		serve([
			{
				method: "POST",
				path: "/v1/messages/batches",
				response: () => Response.json(batch("in_progress")),
			},
		]);

		expect(await send({ id: "0b6f", request })).toEqual({
			kind: "batched",
			batchId: "msgbatch_1",
		});
	});
});

describe("received", () => {
	it("throws the retryable BatchPending while the batch runs", async () => {
		serve([
			{
				method: "GET",
				path: "/v1/messages/batches/msgbatch_1",
				response: () => Response.json(batch("in_progress")),
			},
		]);

		const pending = await failureOf(received("msgbatch_1"));

		expect(pending.type).toBe("BatchPending");
		expect(pending.nonRetryable).toBe(false);
	});

	it("returns the message once the batch has ended", async () => {
		serve([
			{
				method: "GET",
				path: "/v1/messages/batches/msgbatch_1",
				response: () => Response.json(batch("ended")),
			},
			{
				method: "GET",
				path: "/v1/messages/batches/msgbatch_1/results",
				response: () =>
					results({
						custom_id: "0b6f",
						result: { type: "succeeded", message: message(JSON.stringify(answer)) },
					}),
			},
		]);

		expect((await received("msgbatch_1")).id).toBe("msg_1");
	});

	it.each([
		[
			"a request the API rejected",
			{
				type: "errored",
				error: { type: "error", error: { type: "invalid_request_error", message: "bad" } },
			},
			"ClaudeRequestRejected",
		],
		[
			"a server error",
			{ type: "errored", error: { type: "error", error: { type: "api_error", message: "oops" } } },
			"BatchRequestUnanswered",
		],
		["an expired request", { type: "expired" }, "BatchRequestUnanswered"],
		["a cancelled request", { type: "canceled" }, "BatchRequestUnanswered"],
	])("fails for good on %s", async (_, result, type) => {
		serve([
			{
				method: "GET",
				path: "/v1/messages/batches/msgbatch_1",
				response: () => Response.json(batch("ended")),
			},
			{
				method: "GET",
				path: "/v1/messages/batches/msgbatch_1/results",
				response: () => results({ custom_id: "0b6f", result }),
			},
		]);

		const failed = await failureOf(received("msgbatch_1"));

		expect(failed.type).toBe(type);
		expect(failed.nonRetryable).toBe(true);
	});

	it("fails for good on a batch that ended with no result", async () => {
		serve([
			{
				method: "GET",
				path: "/v1/messages/batches/msgbatch_1",
				response: () => Response.json(batch("ended")),
			},
			{
				method: "GET",
				path: "/v1/messages/batches/msgbatch_1/results",
				response: () => results(),
			},
		]);

		expect((await failureOf(received("msgbatch_1"))).type).toBe("BatchRequestUnanswered");
	});
});

describe("answerOf", () => {
	/** answerOf reads a message as the SDK types it; ours are built from plain JSON. */
	const read = (body: object) => answerOf(z.any().parse(body), AnswerSchema);

	it("reads the answer with its schema, and counts a null cache as no tokens", () => {
		expect(read(message(JSON.stringify(answer)))).toEqual({
			answer,
			tokens: {
				inputTokens: 9_000,
				outputTokens: 3_000,
				cacheWriteTokens: 2_000,
				cacheReadTokens: 0,
			},
		});
	});

	it.each([
		[
			"a refusal",
			message("", { stop_reason: "refusal", stop_details: { type: "refusal", category: "cyber" } }),
			"ClaudeRefused",
		],
		[
			"an answer cut off at max_tokens",
			message('{"recap": "A back', { stop_reason: "max_tokens" }),
			"ClaudeAnswerTruncated",
		],
		["text that is not JSON", message("Sure! Here is the plan"), "ClaudeAnswerUnreadable"],
		[
			"JSON outside the schema",
			message(JSON.stringify({ ...answer, score: 9 })),
			"ClaudeAnswerUnreadable",
		],
	])("fails for good on %s", (_, body, type) => {
		const thrown = safe(() => read(body)).error();

		expect(thrown).toBeInstanceOf(ApplicationFailure);
		expect(thrown).toMatchObject({ type, nonRetryable: true });
	});
});
