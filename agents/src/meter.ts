import type { GenerateContentResponse, GenerateContentResponseUsageMetadata } from "@google/genai";
import { safe, type Tokens } from "@xhire/common";
import { z } from "zod";

/**
 * What each request to Claude really used, as Anthropic reports it on the response. LiveKit's own
 * metric cannot say: when a reply is cancelled, as the candidate goes on talking, it reports 0
 * tokens, and its plugin gives the request no way to stop, so Anthropic writes the reply to its end
 * and bills it all. Tried on a request cancelled 100 ms in, with a limit of 400 tokens:
 *
 *   LiveKit    prompt 0,  output 0
 *   Anthropic  input 35,  output 400
 *
 * So a copy of the response is read here to its end, whether or not anyone still listens to the
 * other copy, and what it says is reported once. OpenAI's LLM is metered the same way (meterOpenAi),
 * and Gemini's text-to-speech here too (meterSpeech), as LiveKit's Google plugin reports no tokens
 * at all.
 */

/** A count Anthropic may leave out, or send as null, when there is none of it. */
const CountSchema = z.number().nonnegative().nullish();

/**
 * The events that carry usage. Not strict, unlike what we parse of our own: these are Anthropic's,
 * which adds fields of its own, and only these are read.
 *   message_start  the prompt's tokens, by how each is billed, and the first output token
 *   message_delta  all the output so far, which replaces the count before it
 */
const UsageEventSchema = z.discriminatedUnion("type", [
	z.object({
		type: z.literal("message_start"),
		message: z.object({
			usage: z.object({
				input_tokens: z.number().nonnegative(),
				output_tokens: z.number().nonnegative(),
				cache_creation_input_tokens: CountSchema,
				cache_read_input_tokens: CountSchema,
			}),
		}),
	}),
	z.object({
		type: z.literal("message_delta"),
		usage: z.object({ output_tokens: z.number().nonnegative() }),
	}),
]);

/** A count Anthropic left out, as none of it. */
function readReportedCount(count: number | null | undefined): number {
	if (count === null || count === undefined) return 0;
	return count;
}

/**
 * The tokens so far after one line of the response, which is unchanged by any other line:
 *
 *   data: {"type":"message_start", usage: 35 in, 1 out} → 35 in, 1 out
 *   data: {"type":"message_delta", usage: 400 out}      → 35 in, 400 out
 *   event: message_delta                                → as they were
 */
function addClaudeLineTokens(tokens: Tokens | null, line: string): Tokens | null {
	if (!line.startsWith("data: ")) return tokens;
	const json = safe(() => JSON.parse(line.slice("data: ".length)));
	if (json.errored()) return tokens;
	const event = UsageEventSchema.safeParse(json.unwrap());
	if (!event.success) return tokens;
	if (event.data.type === "message_delta") {
		if (tokens === null) return null;
		return { ...tokens, outputTokens: event.data.usage.output_tokens };
	}
	const { usage } = event.data.message;
	return {
		inputTokens: usage.input_tokens,
		outputTokens: usage.output_tokens,
		cacheWriteTokens: readReportedCount(usage.cache_creation_input_tokens),
		cacheReadTokens: readReportedCount(usage.cache_read_input_tokens),
	};
}

/**
 * The usage OpenAI sends in the last chunk of a streamed chat completion, as LiveKit's plugin asks
 * for it (`stream_options.include_usage`). Not strict, as above; every other chunk has none.
 *   prompt_tokens       the whole prompt, what was read from and written to the cache included
 *   cached_tokens       of those, read from the cache
 *   cache_write_tokens  of those, written to it
 */
const OpenAiUsageSchema = z.object({
	usage: z.object({
		prompt_tokens: z.number().nonnegative(),
		completion_tokens: z.number().nonnegative(),
		prompt_tokens_details: z
			.object({ cached_tokens: CountSchema, cache_write_tokens: CountSchema })
			.nullish(),
	}),
});

/**
 * One usage chunk of an OpenAI-shaped response, the prompt split by how each part is billed, so the
 * input is what was neither read from nor written to the cache. A count larger than the prompt, which
 * should never come, leaves no input rather than less than none:
 *   {prompt 20,000 (cached 18,000, written 1,500), completion 200} → 500 in, 18,000 read, 1,500 written, 200 out
 */
function readChunkTokens(usage: z.infer<typeof OpenAiUsageSchema>["usage"]): Tokens {
	const read = readReportedCount(usage.prompt_tokens_details?.cached_tokens);
	const written = readReportedCount(usage.prompt_tokens_details?.cache_write_tokens);
	return {
		inputTokens: Math.max(0, usage.prompt_tokens - read - written),
		outputTokens: usage.completion_tokens,
		cacheWriteTokens: written,
		cacheReadTokens: read,
	};
}

/** Whether two counts of tokens are the same, every kind of token alike. */
function isSameTokens(one: Tokens, other: Tokens): boolean {
	return (
		one.inputTokens === other.inputTokens &&
		one.outputTokens === other.outputTokens &&
		one.cacheWriteTokens === other.cacheWriteTokens &&
		one.cacheReadTokens === other.cacheReadTokens
	);
}

/**
 * The tokens after one line of an OpenAI-shaped response. OpenAI sends one usage chunk, at the end,
 * with every count; Workers AI sends one with each chunk, of that chunk alone (the prompt on the
 * first), then at the end one with every count again. So the chunks add up, and one that only says
 * the total so far is the end's, not more: a stream cut off midway still counts what it sent.
 *
 *   OpenAI      chunks with no usage, then {prompt 20,000, completion 200}       → 20,000 in, 200 out
 *   Workers AI  {19, 0}, {0, 1} × 5, then the total {19, 5}                      → 19 in, 5 out
 *   Workers AI  cut off after {19, 0}, {0, 1}, {0, 1}                            → 19 in, 2 out
 *   data: {"choices": [...], "usage": null}                                      → as they were
 */
function addOpenAiLineTokens(tokens: Tokens | null, line: string): Tokens | null {
	if (!line.startsWith("data: ")) return tokens;
	const json = safe(() => JSON.parse(line.slice("data: ".length)));
	if (json.errored()) return tokens;
	const chunk = OpenAiUsageSchema.safeParse(json.unwrap());
	if (!chunk.success) return tokens;
	const counted = readChunkTokens(chunk.data.usage);
	if (tokens === null) return counted;
	if (isSameTokens(counted, tokens)) return tokens;
	return {
		inputTokens: tokens.inputTokens + counted.inputTokens,
		outputTokens: tokens.outputTokens + counted.outputTokens,
		cacheWriteTokens: tokens.cacheWriteTokens + counted.cacheWriteTokens,
		cacheReadTokens: tokens.cacheReadTokens + counted.cacheReadTokens,
	};
}

/**
 * Reads the response to its end and reports its tokens, however far it got when it ended: a
 * connection that breaks midway has still billed what it sent. A response with no usage, such as an
 * error's, reports nothing. `addLine` reads one line of the provider's stream (addClaudeLineTokens,
 * addOpenAiLineTokens).
 */
async function readUsage({
	body,
	addLine,
	report,
}: {
	body: ReadableStream<Uint8Array>;
	addLine: (tokens: Tokens | null, line: string) => Tokens | null;
	report: (tokens: Tokens) => void;
}): Promise<void> {
	const seen: { tokens: Tokens | null } = { tokens: null };
	let partial = "";
	await safe(async () => {
		for await (const text of body.pipeThrough(new TextDecoderStream())) {
			/** Every whole line so far; what follows the last newline waits for the rest of its line. */
			const buffered = `${partial}${text}`;
			const end = buffered.lastIndexOf("\n") + 1;
			seen.tokens = buffered.slice(0, end).split("\n").reduce(addLine, seen.tokens);
			partial = buffered.slice(end);
		}
	});
	if (seen.tokens !== null) report(seen.tokens);
}

/** The response as it came, a copy of it read for what the request used, by `addLine`. */
function meterResponse({
	response,
	addLine,
	report,
}: {
	response: Response;
	addLine: (tokens: Tokens | null, line: string) => Tokens | null;
	report: (tokens: Tokens) => void;
}): Response {
	if (response.body === null) return response;
	const [listened, metered] = response.body.tee();
	void readUsage({ body: metered, addLine, report });
	return new Response(listened, response);
}

/** Claude's response as it came, a copy of it read for what the request used (`report`). */
export function meterClaude(response: Response, report: (tokens: Tokens) => void): Response {
	return meterResponse({ response, addLine: addClaudeLineTokens, report });
}

/**
 * OpenAI's streamed chat completion as it came, a copy of it read for what the request used
 * (`report`). Its usage comes only in the last chunk, so a stream cut off before it reports nothing.
 */
export function meterOpenAi(response: Response, report: (tokens: Tokens) => void): Response {
	return meterResponse({ response, addLine: addOpenAiLineTokens, report });
}

/**
 * The tokens one chunk of Gemini's text-to-speech says its request has used so far, or null for a
 * chunk that does not say. Its audio is output tokens, at 25 a second:
 *   { promptTokenCount: 28, candidatesTokenCount: 147 } → 28 in, 147 out
 */
function readSpeechTokens(usage: GenerateContentResponseUsageMetadata | undefined): Tokens | null {
	if (usage?.promptTokenCount === undefined || usage.candidatesTokenCount === undefined)
		return null;
	return {
		inputTokens: usage.promptTokenCount,
		outputTokens: usage.candidatesTokenCount,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
	};
}

/**
 * The chunks of a request to Gemini's text-to-speech as they came, reporting what it used once they
 * end. Every chunk carries the total so far, so a stream cut off as the candidate interrupts still
 * reports what it spoke up to there; one cut off before its first chunk reports nothing.
 *   147 tokens of audio in all, cut off after the chunk that said 60 → 60 out
 */
export async function* meterSpeech(
	chunks: AsyncIterable<GenerateContentResponse>,
	report: (tokens: Tokens) => void,
): AsyncGenerator<GenerateContentResponse> {
	let tokens: Tokens | null = null;
	try {
		for await (const chunk of chunks) {
			tokens = readSpeechTokens(chunk.usageMetadata) ?? tokens;
			yield chunk;
		}
	} finally {
		if (tokens !== null) report(tokens);
	}
}
