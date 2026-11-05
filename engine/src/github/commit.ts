import { COMMIT_BODY_CHARACTERS } from "@/github/criteria";
import type { Commit } from "@/github/repository";
import { truncateText } from "@/shared/text";

/**
 * Reading a commit, wherever it came from: GitHub's API (activities/github) or a clone
 * (assessment/repository.ts). Pure.
 */

/**
 * A commit's message: its first line, then the rest, without the blank line between:
 *   "feat: limit requests\n\nPer key." → { headline: "feat: limit requests", body: "Per key." }
 *   "feat: limit requests"             → { headline: "feat: limit requests", body: null }
 *   "feat: limit requests\n\n"         → { headline: "feat: limit requests", body: null }
 */
export function parseCommitMessage(text: string): { headline: string; body: string | null } {
	const end = text.indexOf("\n");
	if (end < 0) return { headline: text.trim(), body: null };
	const body = text.slice(end + 1).trim();
	return { headline: text.slice(0, end).trim(), body: body === "" ? null : body };
}

/** The commit, its body cut at COMMIT_BODY_CHARACTERS; one with no body as it is. */
export function cutCommitBody(commit: Commit): Commit {
	if (commit.body === null) return commit;
	return { ...commit, body: truncateText({ text: commit.body, max: COMMIT_BODY_CHARACTERS }) };
}
