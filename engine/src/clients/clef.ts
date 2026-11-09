import type { ClefQuestions, Model, Tokens } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * Clef, Cloudflare's decision model on Workers AI. It writes no text: it reads a state (the
 * candidate, with the job next to it) and answers typed questions with a probability for
 * every option. We only ask `choice` questions, declared with @xhire/common's question
 * builder (`choice`, `when`, `each`, `questions`): the options are ours, described in words,
 * and screening reports Clef's probability for each, scoring nothing.
 *
 * Limits: 64 questions and 4 images a request, 64K tokens of context. Images go in as data
 * URLs; Clef fetches nothing itself.
 */

/** The model we ask, by the name the price list (@xhire/common, MODELS) and Workers AI know. */
export const CLEF: Model = "clef";

/**
 * For every question asked, the probability of each of its options; they sum to 1:
 * { "experience-relevance": { "same-role": 0.6, adjacent: 0.4, … }, … }.
 */
export type Answers = Record<string, Record<string, number>>;

/** A count of tokens, as Workers AI reports it. */
const TokenCountSchema = z.number().int().nonnegative();

/**
 * Clef's answer as Workers AI wraps it: the answers, and the tokens the request used, which
 * are what it costs.
 */
const ResponseSchema = z.object({
	success: z.boolean(),
	result: z
		.object({
			answers: z.record(
				z.string(),
				z.object({ type: z.literal("choice"), probabilities: z.record(z.string(), z.number()) }),
			),
			usage: z.object({ input_tokens: TokenCountSchema, output_tokens: TokenCountSchema }),
		})
		.nullish(),
});

/**
 * What Clef answered, and the tokens the request used: what it read (the state, the questions,
 * the images), and what it wrote, which is none, as it answers with probabilities. It keeps no
 * cache.
 */
export type Asked = {
	answers: Answers;
	tokens: Tokens;
	/** Workers AI's response as it came back, each answer's choice and confidence included. */
	response: string;
};

/**
 * Asks Clef the questions over the state and images, in one request to Workers AI. A request it
 * rejects fails with its status; one that answers without every question fails too.
 */
export async function ask({
	state,
	questions,
	images,
}: {
	state: string;
	questions: ClefQuestions;
	images: string[];
}): Promise<Asked> {
	const { accountId, token } = config.cloudflare();
	const response = await fetch(
		`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/cloudflare/${CLEF}`,
		{
			method: "POST",
			headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
			body: JSON.stringify({ model: CLEF, state, questions, images }),
		},
	);
	const detail = await response.text();
	if (!response.ok)
		throw failure({
			service: "Clef",
			type: "ClefRequestRejected",
			status: response.status,
			detail,
		});

	const { success, result } = ResponseSchema.parse(JSON.parse(detail));
	if (!success || !result) throw new Error(`Clef failed: ${detail.slice(0, 500)}`);
	const answers = Object.fromEntries(
		Object.keys(questions).map((id) => {
			const answer = result.answers[id];
			if (answer === undefined) throw new Error(`Clef did not answer ${id}`);
			return [id, answer.probabilities];
		}),
	);
	const tokens: Tokens = {
		inputTokens: result.usage.input_tokens,
		outputTokens: result.usage.output_tokens,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
	};
	return { answers, tokens, response: detail };
}
