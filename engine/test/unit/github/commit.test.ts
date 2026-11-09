import { describe, expect, it } from "vitest";

import { cutCommitBody, parseCommitMessage } from "@/github/commit";
import { COMMIT_BODY_CHARACTERS } from "@/github/criteria";

describe("parseCommitMessage", () => {
	it("splits the first line from the rest, without the blank line between", () => {
		expect(parseCommitMessage("feat: limit requests\n\nPer key.\n")).toEqual({
			headline: "feat: limit requests",
			body: "Per key.",
		});
	});

	it("gives a message of one line no body", () => {
		expect(parseCommitMessage(" feat: limit requests ")).toEqual({
			headline: "feat: limit requests",
			body: null,
		});
	});

	it("gives a message with only blank lines after its first no body", () => {
		expect(parseCommitMessage("feat: limit requests\n\n")).toEqual({
			headline: "feat: limit requests",
			body: null,
		});
	});
});

describe("cutCommitBody", () => {
	/** A commit with this body. */
	const buildCommit = (body: string | null) => ({
		headline: "feat: limit requests",
		body,
		committedAt: 1,
		additions: 2,
		deletions: 3,
		changedFileCount: 4,
	});

	it("cuts a long body, keeping the rest of the commit", () => {
		const long = "z".repeat(COMMIT_BODY_CHARACTERS + 1);

		expect(cutCommitBody(buildCommit(long))).toEqual(
			buildCommit(`${long.slice(0, COMMIT_BODY_CHARACTERS - 1)}…`),
		);
	});

	it("keeps a commit with a short body, or none, as it is", () => {
		expect(cutCommitBody(buildCommit("Per key."))).toEqual(buildCommit("Per key."));
		expect(cutCommitBody(buildCommit(null))).toEqual(buildCommit(null));
	});
});
