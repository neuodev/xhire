import { issue, pullRequest, submission } from "@test/assessment/fixtures";
import { commit } from "@test/github/fixtures";
import { MAX_CHECK_LENGTH, MAX_CHECKS, MAX_INSTRUCTIONS_LENGTH } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { countCharactersForFiles, type Fileless } from "@/assessment/budget";
import {
	CONTEXT_CHARACTERS,
	DESCRIPTION_CHARACTERS,
	FILE_CHARACTERS,
	FILE_OVERHEAD_CHARACTERS,
	TITLE_CHARACTERS,
} from "@/assessment/criteria";
import { QUESTIONS } from "@/assessment/questions";
import { submissionState } from "@/assessment/state";
import type { Submission } from "@/assessment/submission";
import {
	COMMIT_BODY_CHARACTERS,
	MAX_COMMITS,
	MAX_ISSUES,
	MAX_PULL_REQUESTS,
	MAX_TREE_PATHS,
} from "@/github/criteria";

/** A long path in a deep tree, in characters: the tree lists its paths uncut. */
const PATH_CHARACTERS = 60;

/** The submission with its files left out. */
function fileless({ files: _, ...rest }: Submission): Fileless {
	return rest;
}

/** The characters the request takes: its text and its questions as sent. */
function request(full: Submission): number {
	return submissionState(full).length + JSON.stringify(QUESTIONS.render(full)).length;
}

/** The submission, every limit on what Clef reads of it reached. */
function largest(): Submission {
	const text = (length: number) => "x".repeat(length);
	const titled = { title: text(TITLE_CHARACTERS), body: text(DESCRIPTION_CHARACTERS) };
	return submission({
		instructions: text(MAX_INSTRUCTIONS_LENGTH),
		rubric: Array.from({ length: MAX_CHECKS }, () => text(MAX_CHECK_LENGTH)),
		paths: Array.from({ length: MAX_TREE_PATHS }, () => text(PATH_CHARACTERS)),
		commits: {
			latest: Array.from({ length: MAX_COMMITS }, () => ({
				...commit(text(TITLE_CHARACTERS)),
				body: text(COMMIT_BODY_CHARACTERS),
			})),
			total: MAX_COMMITS,
		},
		pullRequests: {
			latest: Array.from({ length: MAX_PULL_REQUESTS }, () => pullRequest(titled)),
			total: MAX_PULL_REQUESTS,
			mergedCount: MAX_PULL_REQUESTS,
		},
		issues: {
			latest: Array.from({ length: MAX_ISSUES }, () => issue(titled)),
			total: MAX_ISSUES,
			closedCount: 0,
		},
	});
}

describe("countCharactersForFiles", () => {
	it("leaves the files the window the text and questions do not take, to the character", () => {
		const base = submission();
		const path = "src/limiter.ts";
		const size = countCharactersForFiles(fileless(base)) - path.length - FILE_OVERHEAD_CHARACTERS;
		const read = [{ path, text: "x".repeat(size), bytes: size }];
		const filled = { ...base, files: { read, unread: 0 } };

		expect(request(filled)).toBeLessThanOrEqual(CONTEXT_CHARACTERS);
		expect(request(filled)).toBeGreaterThan(CONTEXT_CHARACTERS - FILE_OVERHEAD_CHARACTERS);
	});

	it("leaves the files room for a whole cut file even with every limit reached", () => {
		expect(countCharactersForFiles(fileless(largest()))).toBeGreaterThanOrEqual(
			PATH_CHARACTERS + FILE_CHARACTERS + FILE_OVERHEAD_CHARACTERS,
		);
	});
});
