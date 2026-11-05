import type { ClefQuestions, Model, RequestMode, Tokens } from "@xhire/common";
import { type Answers, ask, CLEF } from "@/clients/clef";
import { putObject } from "@/clients/r2";
import { answerKey, schemaKey } from "@/shared/prompts";

/**
 * Asking Clef for an analysis, as every judging activity does: the questions over the text,
 * and the text kept in the bucket, under the key the workflow names (shared/prompts.ts),
 * so a report holds the key, not the text. The questions, Clef's schema, are kept next to it
 * (`schemaKey`), and so is Clef's response once it answers (`answerKey`).
 */

/**
 * A request to a model, as an activity made it: the model, how it was sent, its tokens, the
 * text it read.
 */
export type ModelRequest = Tokens & {
	model: Model;
	/** `batch` through Anthropic's Batch API, at half the cost; Clef is always `direct`. */
	mode: RequestMode;
	/** The key, in the bucket, of the text the model read. */
	prompt: string;
};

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
const TEXT_TYPE = "text/plain; charset=utf-8";

/** How the questions and Clef's response are stored. */
const JSON_TYPE = "application/json";

/** The indent the stored questions are written with, for a person to read them. */
const JSON_INDENT = 2;

/** Turns the texts stored in the bucket into UTF-8 bytes. */
const encoder = new TextEncoder();

/**
 * Stores the text (`state`) under `prompt` and the questions next to it, then asks Clef the
 * questions over the text: stored first, so a request Clef refuses or fails is kept for
 * debugging too; its response follows once it answers. With no question, the answers are empty,
 * and nothing is stored or spent.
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
		putObject({ key: prompt, bytes: encoder.encode(state), contentType: TEXT_TYPE }),
		putObject({ key: schemaKey(prompt), bytes: encoder.encode(schema), contentType: JSON_TYPE }),
	]);
	const { answers, tokens, response } = await ask({ state, questions, images });
	await putObject({
		key: answerKey(prompt),
		bytes: encoder.encode(response),
		contentType: JSON_TYPE,
	});
	return { answers, prompt, request: { model: CLEF, mode: "direct", prompt, ...tokens } };
}
