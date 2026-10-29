/**
 * Where what a model is sent is kept, in the bucket, for debugging: one set of files per
 * request, under prompts/, kept before the request is sent, so a request that fails is kept as
 * well as one that answers. The report keeps the key, not the text, which can run to hundreds of
 * thousands of characters. Pure, so the workflow names the keys itself, and asking again writes
 * over the same files.
 *
 *   promptKey("0b6f…", "cv")                              → prompts/0b6f…/cv.txt
 *   promptKey("0b6f…", "github", "repositories", "ledger") → prompts/0b6f…/github/repositories/ledger.txt
 *   promptKey("agent", "8e76…", "turn-12")                → prompts/agent/8e76…/turn-12.txt
 *
 * Next to the text, under the same name:
 *   - the schema the model answered in (`schemaKey`): the questions Clef answered, or the JSON
 *     schema Claude did;
 *   - for Claude, the whole request as it was sent (`requestKey`): the system prompt, the
 *     conversation, the tools and the schema;
 *   - for Clef, its response as it came back (`answerKey`), once it answers.
 */

/** The extension of a prompt's text. */
const TEXT_EXTENSION = ".txt";

/** The extension of a prompt's schema. */
const SCHEMA_EXTENSION = ".schema.json";

/** The extension of a whole request, as sent. */
const REQUEST_EXTENSION = ".request.json";

/** The extension of what a model answered. */
const ANSWER_EXTENSION = ".json";

/** A part of a key: letters, digits, ".", "_" and "-", as a GitHub repository's name is. */
const PART = /^[A-Za-z0-9._-]+$/u;

/** Parts that would climb the path. */
const RELATIVE = new Set([".", ".."]);

/**
 * The key of the text a model read, from whose it is (an application, or "agent") and what it
 * read; a bad part throws.
 */
export function promptKey(owner: string, ...parts: [string, ...string[]]): string {
	for (const part of [owner, ...parts])
		if (!PART.test(part) || RELATIVE.has(part))
			throw new Error(`A prompt's key takes no part ${JSON.stringify(part)}`);
	return `prompts/${owner}/${parts.join("/")}${TEXT_EXTENSION}`;
}

/**
 * The key of the schema of the request whose text is under `prompt` (a promptKey):
 *   schemaKey("prompts/0b6f…/cv.txt") → prompts/0b6f…/cv.schema.json
 */
export function schemaKey(prompt: string): string {
	return sibling(prompt, SCHEMA_EXTENSION);
}

/**
 * The key of the whole request whose text is under `prompt` (a promptKey):
 *   requestKey("prompts/0b6f…/interviews/7c1e…/plan-attempt-2.txt")
 *   → prompts/0b6f…/interviews/7c1e…/plan-attempt-2.request.json
 */
export function requestKey(prompt: string): string {
	return sibling(prompt, REQUEST_EXTENSION);
}

/**
 * The key of what the model answered to the request whose text is under `prompt` (a promptKey):
 *   answerKey("prompts/0b6f…/github/pick.txt") → prompts/0b6f…/github/pick.json
 */
export function answerKey(prompt: string): string {
	return sibling(prompt, ANSWER_EXTENSION);
}

/** The prompt's key, its text's extension swapped for `extension`. */
function sibling(prompt: string, extension: string): string {
	if (!prompt.endsWith(TEXT_EXTENSION)) throw new Error(`Not a prompt's key: ${prompt}`);
	return `${prompt.slice(0, -TEXT_EXTENSION.length)}${extension}`;
}
