/**
 * Asking Clef for an analysis, as every judging activity does: the questions over the text, each request
 * kept in the bucket in a folder of its own the workflow names (storage in @xhire/common), so a report
 * holds the key, not the text: the text Clef read (prompt.txt), the questions it answered
 * (questions.json), and its response once it answers (answer.json).
 */
import {
	type ClefFiles,
	type ClefQuestions,
	ClefQuestionsSchema,
	type Model,
	type RequestMode,
	type Tokens,
} from "@xhire/common";

import { type Answers, ask, CLEF } from "@/clients/clef";
import { JSON_TYPE, putJson, putText, readR2File } from "@/clients/r2";

/**
 * A request to a model, as an activity made it: the model, how it was sent, its tokens, the
 * text it read.
 */
export type ModelRequest = Tokens & {
	/** The model asked. */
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
	/** Each option's probability, by question. */
	answers: Answers;
	/** The key of the text it read; null when it was asked nothing. */
	prompt: string | null;
	/** The request it took; null when it was asked nothing. */
	request: ModelRequest | null;
};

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
	/** The text Clef reads. */
	state: string;
	/** The questions it answers. */
	questions: ClefQuestions;
	/** Images Clef reads with the text, as data URLs: a profile photo. */
	images?: string[];
}): Promise<Judgement> {
	/** No question: nothing to ask, keep or pay for. */
	if (Object.keys(questions).length === 0) return { answers: {}, prompt: null, request: null };

	/** The request kept, then asked, then its response kept as it came back. */
	await Promise.all([
		putText({ key: files.prompt, text: state }),
		putJson({ key: files.questions, value: questions }),
	]);
	const { answers, tokens, response } = await ask({ state, questions, images });
	await putText({ key: files.answer, text: response, contentType: JSON_TYPE });

	const prompt = files.prompt;
	return { answers, prompt, request: { model: CLEF, mode: "direct", prompt, ...tokens } };
}

/** The questions a request asked Clef, as `judge` kept them; null when the bucket holds none. */
export async function readClefQuestions(questionsKey: string): Promise<ClefQuestions | null> {
	const json = await readR2File(questionsKey);
	if (json === null) return null;
	return ClefQuestionsSchema.parse(JSON.parse(json));
}

/** What Clef read in one request, and the questions it was asked; null for what the bucket holds none of. */
export type ClefRequest = {
	/** The text Clef read. */
	clefPrompt: string | null;
	/** The questions it was asked over it. */
	clefQuestions: ClefQuestions | null;
};

/**
 * What Clef read and was asked in one request, as `judge` kept them. A request never made kept nothing,
 * so both are null:
 *
 *   …/evaluation/review's files → { clefPrompt: "# Job …", clefQuestions: { "question-1": … } }
 *   …/evaluation/coding's files, the call never reached it → { clefPrompt: null, clefQuestions: null }
 */
export async function readClefRequest(files: ClefFiles): Promise<ClefRequest> {
	const [clefPrompt, clefQuestions] = await Promise.all([
		readR2File(files.prompt),
		readClefQuestions(files.questions),
	]);
	return { clefPrompt, clefQuestions };
}
