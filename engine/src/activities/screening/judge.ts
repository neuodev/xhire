import type { ClefQuestions } from "@xhire/common";

import { type Answers, ask, CLEF } from "@/clients/clef";
import { putObject } from "@/clients/r2";
import { schemaKey } from "@/screening/prompts";
import type { ModelRequest } from "@/screening/screened";

/**
 * Asking Clef for a screening, as every judging activity does: the questions over the text,
 * and the text kept in the bucket, under the key the workflow names (screening/prompts.ts),
 * so a report holds the key, not the text. The questions, Clef's schema, are kept next to it
 * (`schemaKey`).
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

/** How the questions Clef answered are stored. */
const SCHEMA_TYPE = "application/json";

/** The indent the stored questions are written with, for a person to read them. */
const JSON_INDENT = 2;

const encoder = new TextEncoder();

/**
 * Stores the text (`state`) under `prompt` and the questions next to it, then asks Clef the
 * questions over the text: stored first, so a request Clef refuses or fails is kept for
 * debugging too. With no question, neither: the answers are empty, nothing is stored, and
 * nothing is spent.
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
	const schema = JSON.stringify(questions, null, JSON_INDENT);
	await Promise.all([
		putObject({ key: prompt, bytes: encoder.encode(state), contentType: PROMPT_TYPE }),
		putObject({ key: schemaKey(prompt), bytes: encoder.encode(schema), contentType: SCHEMA_TYPE }),
	]);
	const { answers, tokens } = await ask({ state, questions, images });
	return { answers, prompt, request: { model: CLEF, mode: "direct", prompt, ...tokens } };
}
