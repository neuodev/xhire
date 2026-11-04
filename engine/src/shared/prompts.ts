import { storage } from "@xhire/common";

/**
 * What the engine calls the keys of what a model is sent, kept in the bucket for debugging: one set
 * of files per request, under prompts/, kept before the request is sent, so a request that fails is
 * kept as well as one that answers. The report keeps the key, not the text, which can run to hundreds
 * of thousands of characters. Pure, so the workflow names the keys itself, and asking again writes
 * over the same files. Where they go is storage.ts's to say (@xhire/common).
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

/**
 * The key of the text a model read, from whose it is (an application, or "agent") and what it
 * read; a bad part throws.
 */
export const promptKey = storage.prompts.text;

/**
 * The key of the schema of the request whose text is under `prompt` (a promptKey):
 *   schemaKey("prompts/0b6f…/cv.txt") → prompts/0b6f…/cv.schema.json
 */
export const schemaKey = storage.prompts.schema;

/**
 * The key of the whole request whose text is under `prompt` (a promptKey):
 *   requestKey("prompts/agent/8e76…/turn-12.txt") → prompts/agent/8e76…/turn-12.request.json
 */
export const requestKey = storage.prompts.request;

/**
 * The key of one attempt's whole request, for a request asked again with feedback (shared/attempts.ts):
 *   attemptKey({ prompt: "prompts/0b6f…/interviews/7c1e…/plan.txt", attempt: 2 })
 *   → prompts/0b6f…/interviews/7c1e…/plan-attempt-2.request.json
 */
export const attemptKey = storage.prompts.attempt;

/**
 * The key of what the model answered to the request whose text is under `prompt` (a promptKey):
 *   answerKey("prompts/0b6f…/github/pick.txt") → prompts/0b6f…/github/pick.json
 */
export const answerKey = storage.prompts.answer;
