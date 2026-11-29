/**
 * Claude, Anthropic's models, for what Clef cannot do: write. Every request asks for JSON in a
 * schema (structured outputs), built from a zod schema with `buildOutputFormat`; our schemas follow
 * ARQ (@xhire/common, arq.ts), so the shape of the answer steers the model.
 *
 * A request reaches Claude one of two ways, as config.anthropic's mode says, and an activity
 * takes one path for both: `sendToClaude`, then `collectBatchAnswer` when it was batched, then
 * `readAnswer`.
 *
 * - `direct` (development, and the preview deployment): the Messages API answers in the same call.
 * - `batch` (main, in production): the request goes in a Message Batch of its own, billed at half
 *   price (@xhire/common, costOf). `collectBatchAnswer` collects the answer once the batch has
 *   ended, usually within minutes, at most 24 hours later. Until then it throws a retryable
 *   BatchPending, so the activity's retry policy is the poll: Temporal adds nothing to the run's
 *   history between attempts, and holds no worker slot while it waits.
 *
 *   const sent = await sendToClaude({ id: interviewId, request, see });     // one activity
 *   if (sent.kind === "batched") message = await collectBatchAnswer(sent.batchId);  // another, polling
 *   const { answer, tokens } = readAnswer(message, PlanSchema);
 *
 * The SDK retries nothing itself: Temporal's retry policies do, so each attempt is visible.
 */
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type {
	JSONOutputFormat,
	Message,
	MessageCreateParamsNonStreaming,
	MessageStreamEvent,
	RefusalStopDetails,
} from "@anthropic-ai/sdk/resources/messages";
import type { MessageBatchResult } from "@anthropic-ai/sdk/resources/messages/batches";
import { ApplicationFailure } from "@temporalio/activity";
import {
	type ApplicationId,
	type ClaudeBatchId,
	ClaudeBatchIdSchema,
	type InterviewId,
	once,
	safe,
	type Tokens,
} from "@xhire/common";
import type { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/** The SDK's client, made once; its fetch is looked up on every request, so tests can stand in. */
const client = once(
	() =>
		new Anthropic({
			apiKey: config.anthropic().apiKey,
			maxRetries: 0,
			fetch: (input, init) => globalThis.fetch(input, init),
		}),
);

/** A request to Claude, as the Messages API takes it, without streaming. */
export type ClaudeRequest = MessageCreateParamsNonStreaming;

/**
 * What a request is about, which names it in its batch: the interview an interview's plan is for,
 * or the application a stage's summary is about.
 */
export type RequestSubject = InterviewId | ApplicationId;

/** What sending a request did: answered it at once (`direct`), or put it in a batch. */
export type Sent =
	| { kind: "answered"; message: Message }
	| { kind: "batched"; batchId: ClaudeBatchId };

/** What Claude answered, read with the schema, and the tokens it took. */
export type Answered<T> = { answer: T; tokens: Tokens };

/** How much of an unreadable answer, and of why, its failure quotes, in characters. */
const UNREADABLE_PREVIEW_CHARS = 500;

/**
 * The `output_config.format` that makes Claude answer in JSON matching the schema. The SDK turns
 * zod into the JSON Schema subset Claude accepts, moving what it cannot enforce (a minimum
 * length, a pattern) into the field's description:
 *   z.strictObject({ recap: z.string().min(1) })
 *   → { type: "json_schema", schema: { type: "object", properties: { recap: { type: "string", … } }, … } }
 */
export function buildOutputFormat(schema: z.ZodType): JSONOutputFormat {
	const format = zodOutputFormat(schema);
	return { type: format.type, schema: format.schema };
}

/**
 * Sends the request the way config.anthropic's mode says. `id`, what the request is about (the
 * interview it plans, the application it summarises), names it in its batch, so the answer can be
 * told apart. Asked directly, the answer is streamed,
 * and `see` is told of each event as Claude writes it, so a caller that waits minutes on a long
 * answer can show it is alive (an activity heartbeats on it); a batch is submitted in seconds, so
 * it tells `see` nothing:
 *   direct → { kind: "answered", message }, `see` called per event
 *   batch  → { kind: "batched", batchId: "msgbatch_01Ds…" }
 */
export async function sendToClaude({
	id,
	request,
	see,
}: {
	/** What the request is about, naming it in its batch. */
	id: RequestSubject;
	/** The request, as sent. */
	request: ClaudeRequest;
	/** Told of each event Claude streams, asked directly. */
	see: (event: MessageStreamEvent) => void;
}): Promise<Sent> {
	if (config.anthropic().mode === "direct")
		return { kind: "answered", message: await streamClaude(request, see) };
	return { kind: "batched", batchId: await submitBatch({ id, request }) };
}

/** Asks the Messages API, which answers in the same call. */
export async function askClaude(request: ClaudeRequest): Promise<Message> {
	return await callClaude(() => client().messages.create(request));
}

/**
 * Asks the Messages API, streaming its answer: `see` gets each event as Claude writes it, and the
 * whole message comes back once it ends, as `askClaude` would return it:
 *   "Hello there" in two pieces → `see` gets message_start, content_block_start, two
 *   content_block_delta, …, message_stop; then the message, its text "Hello there"
 */
export async function streamClaude(
	request: ClaudeRequest,
	see: (event: MessageStreamEvent) => void,
): Promise<Message> {
	return await callClaude(() =>
		client()
			.messages.stream(request)
			.on("streamEvent", (event) => see(event))
			.finalMessage(),
	);
}

/**
 * Puts the request in a batch of its own, named by `id`, and returns the batch's id:
 *   { id: "0b6f2c9e-…", request } → "msgbatch_01Ds…"
 */
export async function submitBatch({
	id,
	request,
}: {
	/** What the request is about, its `custom_id` in the batch. */
	id: RequestSubject;
	/** The request, as sent. */
	request: ClaudeRequest;
}): Promise<ClaudeBatchId> {
	const batch = await callClaude(() =>
		client().messages.batches.create({ requests: [{ custom_id: id, params: request }] }),
	);
	return ClaudeBatchIdSchema.parse(batch.id);
}

/**
 * The answer to a batch's one request, once the batch has ended. While it runs, throws the
 * retryable BatchPending, which the activity's retry policy turns into a poll. A request the
 * batch ended without answering throws a non-retryable failure, as collecting it again changes
 * nothing: ClaudeRequestRejected when the request itself was wrong, BatchRequestUnanswered when
 * it is worth sending again (a server error, the batch expiring or cancelled):
 *   in_progress             → BatchPending, tried again
 *   ended, succeeded        → the message
 *   ended, expired          → BatchRequestUnanswered
 */
export async function collectBatchAnswer(batchId: ClaudeBatchId): Promise<Message> {
	/** Whether the batch has ended; any other status is pending: "in_progress", "canceling". */
	const batch = await callClaude(() => client().messages.batches.retrieve(batchId));
	if (batch.processing_status !== "ended")
		throw ApplicationFailure.retryable(
			`Batch ${batchId} is ${batch.processing_status}`,
			"BatchPending",
		);

	/** Its results, one line per request: this batch holds one, so the first is the answer. */
	const results = await callClaude(() => client().messages.batches.results(batchId));
	const first = await results[Symbol.asyncIterator]().next();
	if (first.done === true)
		throw ApplicationFailure.nonRetryable(
			`Batch ${batchId} ended with no result`,
			"BatchRequestUnanswered",
		);
	return readBatchResult(batchId, first.value.result);
}

/**
 * The message a batch's result holds, or the failure it ended in (see `collectBatchAnswer`):
 *   succeeded                     → its message
 *   errored, invalid_request_error → ClaudeRequestRejected
 *   errored, any other error       → BatchRequestUnanswered
 *   canceled or expired            → BatchRequestUnanswered
 */
function readBatchResult(batchId: ClaudeBatchId, result: MessageBatchResult): Message {
	if (result.type === "succeeded") return result.message;
	if (result.type !== "errored")
		throw ApplicationFailure.nonRetryable(
			`The request in batch ${batchId} was ${result.type}`,
			"BatchRequestUnanswered",
		);
	if (result.error.error.type === "invalid_request_error")
		throw ApplicationFailure.nonRetryable(
			`Claude refused the request in batch ${batchId}: ${result.error.error.message}`,
			"ClaudeRequestRejected",
		);
	throw ApplicationFailure.nonRetryable(
		`Claude failed the request in batch ${batchId}: ${result.error.error.message}`,
		"BatchRequestUnanswered",
	);
}

/**
 * Reads the answer in the message with the schema it was asked in, and the tokens it took. The
 * failures are non-retryable, as asking the same again gives the same: ClaudeRefused when a safety
 * classifier declined (`stop_reason: "refusal"`), ClaudeAnswerTruncated when it ran out of
 * `max_tokens`, ClaudeAnswerUnreadable when the text is not JSON in the schema:
 *   '{"recap":"Builds payments"}', end_turn → { answer: { recap: "Builds payments" }, tokens }
 *   '{"recap":', max_tokens                → ClaudeAnswerTruncated
 */
export function readAnswer<T>(message: Message, schema: z.ZodType<T>): Answered<T> {
	/** An answer cut short, or never given, is no answer to read. */
	if (message.stop_reason === "refusal")
		throw ApplicationFailure.nonRetryable(describeRefusal(message.stop_details), "ClaudeRefused");
	if (message.stop_reason === "max_tokens")
		throw ApplicationFailure.nonRetryable(
			`Claude ran out of its ${message.usage.output_tokens} output tokens`,
			"ClaudeAnswerTruncated",
		);

	/** Its text blocks, joined: [text '{"recap":', text '"Builds payments"}'] → one JSON text. */
	const text = message.content
		.filter((block) => block.type === "text")
		.map((block) => block.text)
		.join("");

	/** The text as JSON, then in the schema; either failing is an unreadable answer. */
	const json = safe(() => JSON.parse(text));
	if (json.errored()) throw buildUnreadableFailure(json.error(), text);
	const answer = schema.safeParse(json.unwrap());
	if (!answer.success) throw buildUnreadableFailure(answer.error, text);
	return { answer: answer.data, tokens: countTokens(message) };
}

/**
 * Why Claude declined, as its failure says it: the category its safety classifier gives, when
 * it gives one:
 *   { category: "cyber" } → "Claude declined to answer (cyber)"
 *   null                  → "Claude declined to answer"
 */
function describeRefusal(details: RefusalStopDetails | null): string {
	if (details === null || details.category === null) return "Claude declined to answer";
	return `Claude declined to answer (${details.category})`;
}

/**
 * The failure of an answer not in the schema, saying why and how the answer began, each cut to
 * UNREADABLE_PREVIEW_CHARS (500) characters:
 *   SyntaxError "Unexpected end of JSON input", '{"recap":'
 *   → Claude's answer is not in the schema (Unexpected end of JSON input): {"recap":
 */
function buildUnreadableFailure(reason: Error, text: string): ApplicationFailure {
	return ApplicationFailure.nonRetryable(
		`Claude's answer is not in the schema (${reason.message.slice(0, UNREADABLE_PREVIEW_CHARS)}): ${text.slice(0, UNREADABLE_PREVIEW_CHARS)}`,
		"ClaudeAnswerUnreadable",
	);
}

/**
 * The tokens a message took, by how each is billed:
 *   usage { input 1,000, output 500, cache_creation null, cache_read 2,000 }
 *   → { inputTokens: 1,000, outputTokens: 500, cacheWriteTokens: 0, cacheReadTokens: 2,000 }
 */
export function countTokens(message: Message): Tokens {
	return {
		inputTokens: message.usage.input_tokens,
		outputTokens: message.usage.output_tokens,
		cacheWriteTokens: countCacheTokens(message.usage.cache_creation_input_tokens),
		cacheReadTokens: countCacheTokens(message.usage.cache_read_input_tokens),
	};
}

/**
 * A cache count as the API gives it: null when the request used no cache, which is no tokens:
 *   2,000 → 2,000;  null → 0
 */
function countCacheTokens(count: number | null): number {
	if (count === null) return 0;
	return count;
}

/**
 * Runs a call to the API, turning an error response into the failure the activity throws
 * (clients/failure.ts): non-retryable ClaudeRequestRejected when the request is wrong, a plain,
 * retryable Error when it passes (429, 5xx, a lost connection):
 *   400 invalid_request_error → ClaudeRequestRejected;  529 overloaded → Error, tried again
 */
async function callClaude<T>(request: () => Promise<T>): Promise<T> {
	const result = await safe(request);
	if (result.succeeded()) return result.unwrap();

	/** An error with no HTTP status (a lost connection) is passed on as it is, to be tried again. */
	const error = result.error();
	if (!(error instanceof Anthropic.APIError) || error.status === undefined) throw error;
	throw failure({
		service: "Claude",
		type: "ClaudeRequestRejected",
		status: error.status,
		detail: error.message,
	});
}
