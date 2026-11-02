/**
 * The tag our own context is wrapped in (Plan.readContext, in tasks/index.ts). It is added after the
 * conversation, where Anthropic takes only the user's and the assistant's turns, so it lands in
 * the user's turn: the tag is how the model tells our words from theirs, as each task's
 * instructions say.
 */
export const CONTEXT_TAG = "xhire-context";

/**
 * Our context as the model reads it, in the user's turn:
 *
 *   wrapContextNote("Clock: 6 of 15 minutes used, 9 left.")
 *   → "<xhire-context>Clock: 6 of 15 minutes used, 9 left.</xhire-context>"
 */
export function wrapContextNote(text: string): string {
	return `<${CONTEXT_TAG}>${text}</${CONTEXT_TAG}>`;
}
