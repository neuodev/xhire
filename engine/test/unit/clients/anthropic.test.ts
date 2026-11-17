/**
 * The Claude client, with Anthropic's API stood in for at `fetch`: asking directly or streaming,
 * batching and collecting, reading answers, and which way each deployment's requests go.
 */
import { ApplicationFailure } from "@temporalio/activity";
import { MockActivityEnvironment } from "@temporalio/testing";
import { streamedAnswer } from "@test/claude";
import { BATCH_ID } from "@test/ids";
import { check, InterviewIdSchema, safe } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
	askClaude,
	buildOutputFormat,
	type ClaudeRequest,
	collectBatchAnswer,
	readAnswer,
	sendToClaude,
	streamClaude,
	submitBatch,
} from "@/clients/anthropic";

/** A small ARQ schema: a recap, the answer, a check. */
const AnswerSchema = z.strictObject({
	recap: z.string().describe("The job, in your own words."),
	question: z.string(),
	checks: z.strictObject({ open: check("Is the question open-ended?") }),
});

/** An answer in AnswerSchema. */
const answer = {
	recap: "A backend role on payments.",
	question: "How did you design the ledger?",
	checks: { open: { rationale: "It asks how.", isSatisfied: true } },
};

/** The interview a request plans, which names it in its batch. */
const INTERVIEW_ID = InterviewIdSchema.parse("0b6f2c9e-1d4a-4c8e-9f3b-7a2d5e6c8b10");

/** A request asking in AnswerSchema. */
const request: ClaudeRequest = {
	model: "claude-sonnet-5-5",
	max_tokens: 16_000,
	messages: [{ role: "user", content: "Plan the interview." }],
	output_config: { format: buildOutputFormat(AnswerSchema) },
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
		id: BATCH_ID,
		type: "message_batch",
		processing_status: status,
		results_url: `https://api.anthropic.com/v1/messages/batches/${BATCH_ID}/results`,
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

/** Serves an ended batch whose results file holds `lines`. */
function serveEndedBatch(...lines: object[]) {
	return serve([
		{
			method: "GET",
			path: `/v1/messages/batches/${BATCH_ID}`,
			response: () => Response.json(batch("ended")),
		},
		{
			method: "GET",
			path: `/v1/messages/batches/${BATCH_ID}/results`,
			response: () => results(...lines),
		},
	]);
}

/** Runs the promise and returns the Temporal failure it rejects with. */
async function failureOf(promise: Promise<unknown>): Promise<ApplicationFailure> {
	const error = (await safe(promise)).error();
	if (!(error instanceof ApplicationFailure)) throw new Error(`Expected a failure, got ${error}`);
	return error;
}

/** Temporal's activity context, in production, for an activity of the workflow with this id. */
function productionActivityOf(workflowId: string): MockActivityEnvironment {
	vi.stubEnv("NODE_ENV", "production");
	return new MockActivityEnvironment({
		workflowExecution: { workflowId, runId: "7f3c2a10-0000-4000-8000-000000000000" },
	});
}

/** The API's two ways in: a batch submitted, and a message streamed at once. */
function serveBothModes() {
	return serve([
		{
			method: "POST",
			path: "/v1/messages/batches",
			response: () => Response.json(batch("in_progress")),
		},
		{
			method: "POST",
			path: "/v1/messages",
			response: () =>
				streamedAnswer({
					content: [{ type: "text", text: "Hello there" }],
					stop_reason: "end_turn",
					usage: {
						input_tokens: 10,
						output_tokens: 2,
						cache_creation_input_tokens: null,
						cache_read_input_tokens: null,
					},
				}),
		},
	]);
}

/** The paths of the API's requests, in order: ["/v1/messages"] for one asked at once. */
function pathsOf(fetch: ReturnType<typeof serve>): string[] {
	return fetch.mock.calls.map(([input]) => new URL(String(input)).pathname);
}

beforeEach(() => {
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("buildOutputFormat", () => {
	it("asks for JSON in the schema, its fields in the order the schema asks them", () => {
		const format = buildOutputFormat(AnswerSchema);

		expect(format.type).toBe("json_schema");
		expect(Object.keys(format.schema.properties ?? {})).toEqual(["recap", "question", "checks"]);
		expect(format.schema.additionalProperties).toBe(false);
		expect(JSON.stringify(format)).toContain("Is the question open-ended?");
	});
});

describe("askClaude", () => {
	it("posts the request to the Messages API with the key, and returns the message", async () => {
		const fetch = serve([
			{
				method: "POST",
				path: "/v1/messages",
				response: () => Response.json(message(JSON.stringify(answer))),
			},
		]);

		const answered = await askClaude(request);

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
		const rejected = await failureOf(askClaude(request));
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
		const limited = (await safe(askClaude(request))).error();
		expect(limited).toBeInstanceOf(Error);
		expect(limited).not.toBeInstanceOf(ApplicationFailure);
	});

	it("passes a lost connection, which has no status, to the retry policy as it is", async () => {
		vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("fetch failed"));

		const lost = (await safe(askClaude(request))).error();

		expect(lost).toBeInstanceOf(Error);
		expect(lost).not.toBeInstanceOf(ApplicationFailure);
	});
});

describe("streamClaude", () => {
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

		const streamed = await streamClaude(request, (event) => seen.push(event.type));

		expect(streamed.content).toMatchObject([{ type: "text", text: "Hello there" }]);
		expect(streamed.stop_reason).toBe("end_turn");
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

		expect((await failureOf(streamClaude(request, () => undefined))).type).toBe(
			"ClaudeRequestRejected",
		);
	});
});

describe("submitBatch", () => {
	it("puts the request in a batch of its own, named by the interview, and returns the batch", async () => {
		const fetch = serve([
			{
				method: "POST",
				path: "/v1/messages/batches",
				response: () => Response.json(batch("in_progress")),
			},
		]);

		expect(await submitBatch({ id: INTERVIEW_ID, request })).toBe(BATCH_ID);
		const [, init] = fetch.mock.calls.at(0) ?? [];
		expect(JSON.parse(String(init?.body))).toEqual({
			requests: [{ custom_id: INTERVIEW_ID, params: request }],
		});
	});
});

describe("sendToClaude", () => {
	it("asks at once on the local stack, where someone is watching", async () => {
		const fetch = serveBothModes();

		const sent = await sendToClaude({ id: INTERVIEW_ID, request, see: () => undefined });

		expect(sent.kind).toBe("answered");
		expect(pathsOf(fetch)).toEqual(["/v1/messages"]);
	});

	it("batches a main workflow's request in production, at half price", async () => {
		serveBothModes();

		const sent = await productionActivityOf("main:application-0b6f2c9e").run(() =>
			sendToClaude({ id: INTERVIEW_ID, request, see: () => undefined }),
		);

		expect(sent).toEqual({ kind: "batched", batchId: BATCH_ID });
	});

	/** A demo on preview is watched as it happens, so it is never kept waiting on a batch. */
	it("asks a preview workflow's request at once in production, never in a batch", async () => {
		const fetch = serveBothModes();

		const kind = await productionActivityOf("preview:application-0b6f2c9e").run(
			async () => (await sendToClaude({ id: INTERVIEW_ID, request, see: () => undefined })).kind,
		);

		expect(kind).toBe("answered");
		expect(pathsOf(fetch)).toEqual(["/v1/messages"]);
	});
});

describe("collectBatchAnswer", () => {
	it("throws the retryable BatchPending while the batch runs", async () => {
		serve([
			{
				method: "GET",
				path: `/v1/messages/batches/${BATCH_ID}`,
				response: () => Response.json(batch("in_progress")),
			},
		]);

		const pending = await failureOf(collectBatchAnswer(BATCH_ID));

		expect(pending.type).toBe("BatchPending");
		expect(pending.nonRetryable).toBe(false);
	});

	it("returns the message once the batch has ended", async () => {
		serveEndedBatch({
			custom_id: INTERVIEW_ID,
			result: { type: "succeeded", message: message(JSON.stringify(answer)) },
		});

		expect((await collectBatchAnswer(BATCH_ID)).id).toBe("msg_1");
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
		serveEndedBatch({ custom_id: INTERVIEW_ID, result });

		const failed = await failureOf(collectBatchAnswer(BATCH_ID));

		expect(failed.type).toBe(type);
		expect(failed.nonRetryable).toBe(true);
	});

	it("fails for good on a batch that ended with no result", async () => {
		serveEndedBatch();

		expect((await failureOf(collectBatchAnswer(BATCH_ID))).type).toBe("BatchRequestUnanswered");
	});
});

describe("readAnswer", () => {
	/** readAnswer reads a message as the SDK types it; ours are built from plain JSON. */
	const read = (body: object) => readAnswer(z.any().parse(body), AnswerSchema);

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

	it("says the category of a refusal when Claude gives one, and only then", () => {
		const refused = (details: object | null) =>
			safe(() => read(message("", { stop_reason: "refusal", stop_details: details }))).error();

		expect(refused({ type: "refusal", category: "cyber" })).toMatchObject({
			message: "Claude declined to answer (cyber)",
		});
		expect(refused({ type: "refusal", category: null })).toMatchObject({
			message: "Claude declined to answer",
		});
		expect(refused(null)).toMatchObject({ message: "Claude declined to answer" });
	});
});
