import type { ClefQuestions } from "@xhire/common";

import { type Answers, ask, CLEF } from "@/clients/clef";
import { putObject } from "@/clients/r2";
import type { ModelRequest } from "@/screening/screened";

/**
 * Asking Clef for a screening, as every judging activity does: the questions over the text,
 * and the text kept in the bucket, under the key the workflow names (screening/prompts.ts),
 * so a report holds the key, not the text.
 */

/**
 * What Clef answered, the key of the text it read, and the request it took (its model and
 * tokens), which the workflow records as spent. Null when it was asked nothing.
 */
export type Judgement = {
	answers: Answers;
	prompt: string | null;
	request: ModelRequest | null;
};

/** How the text Clef read is stored. */
const PROMPT_TYPE = "text/plain; charset=utf-8";

const encoder = new TextEncoder();

/**
 * Asks Clef the questions over the text (`state`), and stores the text under `prompt`, side by
 * side. With no question, neither: the answers are empty, nothing is stored, and nothing is
 * spent.
 */
export async function judge({
	prompt,
	state,
	questions,
	images = [],
}: {
	/** The key to keep the text under: prompts/<application id>/…/<part>.txt. */
	prompt: string;
	state: string;
	questions: ClefQuestions;
	/** Images Clef reads with the text, as data URLs: a profile photo. */
	images?: string[];
}): Promise<Judgement> {
	if (Object.keys(questions).length === 0) return { answers: {}, prompt: null, request: null };
	const [{ answers, tokens }] = await Promise.all([
		ask({ state, questions, images }),
		putObject({ key: prompt, bytes: encoder.encode(state), contentType: PROMPT_TYPE }),
	]);
	return { answers, prompt, request: { model: CLEF, mode: "direct", prompt, ...tokens } };
}
