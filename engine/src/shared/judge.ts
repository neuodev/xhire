import type { ClefFiles, ClefQuestions, Model, RequestMode, Tokens } from "@xhire/common";
import { type Answers, ask, CLEF } from "@/clients/clef";
import { putObject } from "@/clients/r2";

/**
 * Asking Clef for an analysis, as every judging activity does: the questions over the text, each request
 * kept in the bucket in a folder of its own the workflow names (storage in @xhire/common), so a report
 * holds the key, not the text: the text Clef read (prompt.txt), the questions it answered
 * (questions.json), and its response once it answers (answer.json).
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
 * Stores the text (`state`) and the questions in the request's folder, then asks Clef the questions over
 * the text: stored first, so a request Clef refuses or fails is kept for debugging too; its response
 * follows once it answers. With no question, the answers are empty, and nothing is stored or spent.
 */
export async function judge({
	files,
	state,
	questions,
	images = [],
}: {
	/** Where the request's files go: …/prompts/cv/prompt.txt, questions.json, answer.json. */
	files: ClefFiles;
	state: string;
	questions: ClefQuestions;
	/** Images Clef reads with the text, as data URLs: a profile photo. */
	images?: string[];
}): Promise<Judgement> {
	if (Object.keys(questions).length === 0) return { answers: {}, prompt: null, request: null };
	const questionsJson = JSON.stringify(questions, null, JSON_INDENT);
	await Promise.all([
		putObject({ key: files.prompt, bytes: encoder.encode(state), contentType: TEXT_TYPE }),
		putObject({
			key: files.questions,
			bytes: encoder.encode(questionsJson),
			contentType: JSON_TYPE,
		}),
	]);
	const { answers, tokens, response } = await ask({ state, questions, images });
	await putObject({ key: files.answer, bytes: encoder.encode(response), contentType: JSON_TYPE });
	const prompt = files.prompt;
	return { answers, prompt, request: { model: CLEF, mode: "direct", prompt, ...tokens } };
}
