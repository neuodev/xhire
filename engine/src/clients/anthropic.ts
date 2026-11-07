import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type {
	JSONOutputFormat,
	Message,
	MessageCreateParamsNonStreaming,
	MessageStreamEvent,
} from "@anthropic-ai/sdk/resources/messages";
import type { MessageBatchResult } from "@anthropic-ai/sdk/resources/messages/batches";
import { ApplicationFailure } from "@temporalio/activity";
import { once, safe, type Tokens } from "@xhire/common";
import type { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * Claude, Anthropic's models, for what Clef cannot do: write. Every request asks for JSON in a
 * schema (structured outputs), built from a zod schema with `outputFormat`; our schemas follow
 * ARQ (@xhire/common, arq.ts), so the shape of the answer steers the model.
 *
 * A request reaches Claude one of two ways, as config.anthropic's mode says, and an activity
 * takes one path for both: `send`, then `received` when it was batched, then `answerOf`.
 *
 * - `direct` (development): the Messages API answers in the same call.
 * - `batch` (production): the request goes in a Message Batch of its own, billed at half price
 *   (@xhire/common, costOf). `received` collects the answer once the batch has ended,
 *   usually within minutes, at most 24 hours later. Until then it throws a retryable
 *   BatchPending, so the activity's retry policy is the poll: Temporal adds nothing to the
 *   run's history between attempts, and holds no worker slot while it waits.
 *
 *   const sent = await send({ id: interviewId, request });      // one activity
 *   if (sent.kind === "batched") message = await received(sent.batchId);  // another, polling
 *   const { answer, tokens } = answerOf(message, PlanSchema);
 *
 * The SDK retries nothing itself: Temporal's retry policies do, so each attempt is visible.
 */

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

/** What sending a request did: answered it at once (`direct`), or put it in a batch. */
export type Sent = { kind: "answered"; message: Message } | { kind: "batched"; batchId: string };

/**
 * The `output_config.format` that makes Claude answer in JSON matching the schema. The SDK turns
 * zod into the JSON Schema subset Claude accepts, moving what it cannot enforce (a minimum
 * length, a pattern) into the field's description.
 */
export function outputFormat(schema: z.ZodType): JSONOutputFormat {
	const { type, schema: json } = zodOutputFormat(schema);
	return { type, schema: json };
}

/**
 * Sends the request the way config.anthropic's mode says. `id` names it in its batch (letters,
 * digits, `-` and `_`, at most 64: a uuid fits), so the answer can be told apart. Asked directly,
 * the answer is streamed, and `see` is told of each event as Claude writes it, so a caller that
 * waits minutes on a long answer can show it is alive (an activity heartbeats on it); a batch is
 * submitted in seconds, so it tells `see` nothing.
 *   direct → { kind: "answered", message }, `see` called per event;  batch → { kind: "batched", batchId }
 */
export async function send({
	id,
	request,
	see,
}: {
	id: string;
	request: ClaudeRequest;
	see: (event: MessageStreamEvent) => void;
}): Promise<Sent> {
	if (config.anthropic().mode === "direct")
		return { kind: "answered", message: await streamed(request, see) };
	return { kind: "batched", batchId: await submit({ id, request }) };
}

/** Asks the Messages API, which answers in the same call. */
export async function ask(request: ClaudeRequest): Promise<Message> {
	return await call(() => client().messages.create(request));
}

/**
 * Asks the Messages API, streaming its answer: `see` gets each event as Claude writes it, and the
 * whole message comes back once it ends, as `ask` would return it.
 */
export async function streamed(
	request: ClaudeRequest,
	see: (event: MessageStreamEvent) => void,
): Promise<Message> {
	return await call(async () => {
		const stream = client().messages.stream(request);
		for await (const event of stream) see(event);
		return await stream.finalMessage();
	});
}

/** Puts the request in a batch of its own, and returns the batch's id. */
export async function submit({
	id,
	request,
}: {
	id: string;
	request: ClaudeRequest;
}): Promise<string> {
	const batch = await call(() =>
		client().messages.batches.create({ requests: [{ custom_id: id, params: request }] }),
	);
	return batch.id;
}

/**
 * The answer to a batch's one request, once the batch has ended. While it runs, throws the
 * retryable BatchPending, which the activity's retry policy turns into a poll. A request the
 * batch ended without answering throws a non-retryable failure, as collecting it again changes
 * nothing: ClaudeRequestRejected when the request itself was wrong, BatchRequestUnanswered when
 * it is worth sending again (a server error, the batch expiring or cancelled).
 */
export async function received(batchId: string): Promise<Message> {
	const batch = await call(() => client().messages.batches.retrieve(batchId));
	if (batch.processing_status !== "ended")
		throw ApplicationFailure.retryable(
			`Batch ${batchId} is ${batch.processing_status}`,
			"BatchPending",
		);
	const results = await call(() => client().messages.batches.results(batchId));
	for await (const { result } of results) return answered(batchId, result);
	throw ApplicationFailure.nonRetryable(
		`Batch ${batchId} ended with no result`,
		"BatchRequestUnanswered",
	);
}

/** The message a batch's result holds, or the failure it ended in (see `received`). */
function answered(batchId: string, result: MessageBatchResult): Message {
	switch (result.type) {
		case "succeeded":
			return result.message;
		case "errored":
			if (result.error.error.type === "invalid_request_error")
				throw ApplicationFailure.nonRetryable(
					`Claude refused the request in batch ${batchId}: ${result.error.error.message}`,
					"ClaudeRequestRejected",
				);
			throw ApplicationFailure.nonRetryable(
				`Claude failed the request in batch ${batchId}: ${result.error.error.message}`,
				"BatchRequestUnanswered",
			);
		case "canceled":
		case "expired":
			throw ApplicationFailure.nonRetryable(
				`The request in batch ${batchId} was ${result.type}`,
				"BatchRequestUnanswered",
			);
	}
}

/** What Claude answered, read with the schema, and the tokens it took. */
export type Answered<T> = { answer: T; tokens: Tokens };

/** How much of an unreadable answer, and of why, its failure quotes, in characters. */
const UNREADABLE_PREVIEW_CHARS = 500;

/**
 * Reads the answer in the message with the schema it was asked in. The failures are
 * non-retryable, as asking the same again gives the same: ClaudeRefused when a safety
 * classifier declined (`stop_reason: "refusal"`), ClaudeAnswerTruncated when it ran out of
 * `max_tokens`, ClaudeAnswerUnreadable when the text is not JSON in the schema.
 */
export function answerOf<T>(message: Message, schema: z.ZodType<T>): Answered<T> {
	if (message.stop_reason === "refusal")
		throw ApplicationFailure.nonRetryable(
			`Claude declined to answer (${message.stop_details?.category ?? "no category"})`,
			"ClaudeRefused",
		);
	if (message.stop_reason === "max_tokens")
		throw ApplicationFailure.nonRetryable(
			`Claude ran out of its ${message.usage.output_tokens} output tokens`,
			"ClaudeAnswerTruncated",
		);
	const text = message.content
		.flatMap((block) => (block.type === "text" ? [block.text] : []))
		.join("");
	const json = safe(() => JSON.parse(text));
	if (json.errored()) throw unreadableAnswer(json.error(), text);
	const answer = schema.safeParse(json.unwrap());
	if (!answer.success) throw unreadableAnswer(answer.error, text);
	return { answer: answer.data, tokens: tokensOf(message) };
}

/** The failure of an answer not in the schema, saying why, and how the answer began. */
function unreadableAnswer(reason: Error, text: string): ApplicationFailure {
	return ApplicationFailure.nonRetryable(
		`Claude's answer is not in the schema (${reason.message.slice(0, UNREADABLE_PREVIEW_CHARS)}): ${text.slice(0, UNREADABLE_PREVIEW_CHARS)}`,
		"ClaudeAnswerUnreadable",
	);
}

/**
 * The tokens a message took, by how each is billed. The API leaves the cache counts null when
 * the request used no cache: no tokens.
 */
export function tokensOf({ usage }: Message): Tokens {
	return {
		inputTokens: usage.input_tokens,
		outputTokens: usage.output_tokens,
		cacheWriteTokens: usage.cache_creation_input_tokens ?? 0,
		cacheReadTokens: usage.cache_read_input_tokens ?? 0,
	};
}

/**
 * Runs a call to the API, turning an error response into the failure the activity throws
 * (clients/failure.ts): non-retryable ClaudeRequestRejected when the request is wrong, a plain,
 * retryable Error when it passes (429, 5xx, a lost connection).
 */
async function call<T>(request: () => Promise<T>): Promise<T> {
	const result = await safe(request);
	if (result.succeeded()) return result.unwrap();
	const error = result.error();
	if (!(error instanceof Anthropic.APIError) || error.status === undefined) throw error;
	throw failure({
		service: "Claude",
		type: "ClaudeRequestRejected",
		status: error.status,
		detail: error.message,
	});
}
