import type { ClefQuestions } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * Clef, Cloudflare's decision model on Workers AI. It writes no text: it reads a state (the
 * candidate, with the job next to it) and answers typed questions with a probability for
 * every option. We only ask `choice` questions, declared with @xhire/common's question
 * builder (`choice`, `when`, `each`, `questions`): the options are ours, described in words,
 * and we map each to a share of points ourselves (docs/algorithm/linkedin.md).
 *
 * Limits: 64 questions and 4 images a request, 64K tokens of context. Images go in as data
 * URLs; Clef fetches nothing itself.
 */

const MODEL = "clef";

/**
 * For every question asked, the probability of each of its options; they sum to 1:
 * { "experience-relevance": { "same-role": 0.6, adjacent: 0.4, … }, … }.
 */
export type Answers = Record<string, Record<string, number>>;

/** What Clef found, and the text it read, which the report keeps. */
export type Judgement = { answers: Answers; read: string };

const ResponseSchema = z.object({
	success: z.boolean(),
	result: z
		.object({
			answers: z.record(
				z.string(),
				z.object({ type: z.literal("choice"), probabilities: z.record(z.string(), z.number()) }),
			),
		})
		.nullish(),
});

export async function ask({
	state,
	questions,
	images,
}: {
	state: string;
	questions: ClefQuestions;
	images: string[];
}): Promise<Answers> {
	const { accountId, token } = config.cloudflare();
	const response = await fetch(
		`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/@cf/cloudflare/${MODEL}`,
		{
			method: "POST",
			headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
			body: JSON.stringify({ model: MODEL, state, questions, images }),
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
	return Object.fromEntries(
		Object.keys(questions).map((id) => {
			const answer = result.answers[id];
			if (answer === undefined) throw new Error(`Clef did not answer ${id}`);
			return [id, answer.probabilities];
		}),
	);
}
