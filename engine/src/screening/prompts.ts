/**
 * Where the text Clef read for a screening is kept, in the bucket: one file per request, under
 * prompts/ and the application, named for what Clef read. The report keeps the key, not the
 * text, which can run to hundreds of thousands of characters. Pure, so the workflow names the
 * keys itself, and screening again writes over the same files.
 *
 *   promptKey("0b6f…", "cv")                              → prompts/0b6f…/cv.txt
 *   promptKey("0b6f…", "github", "repositories", "ledger") → prompts/0b6f…/github/repositories/ledger.txt
 */

/** A part of a key: letters, digits, ".", "_" and "-", as a GitHub repository's name is. */
const PART = /^[A-Za-z0-9._-]+$/u;

/** Parts that would climb the path. */
const RELATIVE = new Set([".", ".."]);

/** The key of the text Clef read, from the application and what it read; a bad part throws. */
export function promptKey(applicationId: string, ...parts: [string, ...string[]]): string {
	for (const part of [applicationId, ...parts])
		if (!PART.test(part) || RELATIVE.has(part))
			throw new Error(`A prompt's key takes no part ${JSON.stringify(part)}`);
	return `prompts/${applicationId}/${parts.join("/")}.txt`;
}
