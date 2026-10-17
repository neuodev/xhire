import { code, pullRequest, repository } from "@test/github/fixtures";
import { describe, expect, it } from "vitest";

import {
	COMMIT_STREAM,
	COMPLEXITY,
	DOCS,
	ERROR_HANDLING,
	MAX_PICKED,
	PICK,
	PULL_REQUEST_KIND,
	SECURITY,
	STRUCTURE,
	TESTING,
} from "@/github/criteria";
import {
	picked,
	pickQuestions,
	pullRequestQuestions,
	QUESTION,
	repositoryQuestions,
} from "@/github/questions";

/** Repositories named a, b, c, … in the profile's order. */
function named(...names: string[]) {
	return names.map((name) => repository({ name }));
}

/** The names of the picked repositories. */
function names(...args: Parameters<typeof picked>): string[] {
	return picked(...args).map(({ name }) => name);
}

describe("pickQuestions", () => {
	it("asks one question per repository, numbered as the text numbers them", () => {
		const asked = pickQuestions.render({ repositories: named("a", "b") });

		expect(Object.keys(asked)).toEqual([QUESTION.pick(1), QUESTION.pick(2)]);
		expect(asked["pick-2"]?.instructions).toMatch(/^Repository 2: /);
		expect(asked["pick-2"]?.criteria).toEqual(PICK);
		expect(asked["pick-2"]?.instructions).toContain("for the job they applied to (# Job)?");
	});

	it("asks nothing with no repository", () => {
		expect(pickQuestions.render({ repositories: [] })).toEqual({});
	});
});

describe("picked", () => {
	it("keeps the repositories Clef finds more likely worth reading than not", () => {
		const answers = {
			"pick-1": { skip: 0.9, relevant: 0.1 },
			"pick-2": { skip: 0.4, relevant: 0.6 },
			"pick-3": { skip: 0.5, interesting: 0.5 },
		};

		expect(names(named("a", "b", "c"), answers)).toEqual(["b"]);
	});

	it("puts the least likely skipped first, interesting or relevant alike", () => {
		const answers = {
			"pick-1": { skip: 0.3, relevant: 0.7 },
			"pick-2": { skip: 0.1, interesting: 0.9 },
		};

		expect(names(named("a", "b"), answers)).toEqual(["b", "a"]);
	});

	it("between two as likely skipped, puts the more relevant first, then the latest pushed", () => {
		const answers = {
			"pick-1": { skip: 0.1, interesting: 0.9 },
			"pick-2": { skip: 0.1, interesting: 0.4, relevant: 0.5 },
			"pick-3": { skip: 0.1, interesting: 0.9 },
		};

		expect(names(named("a", "b", "c"), answers)).toEqual(["b", "a", "c"]);
	});

	it("keeps at most MAX_PICKED", () => {
		const repositories = named(...Array.from({ length: MAX_PICKED + 2 }, (_, i) => `r${i}`));
		const answers = Object.fromEntries(
			repositories.map((_, index) => [QUESTION.pick(index + 1), { relevant: 1 }]),
		);

		expect(picked(repositories, answers)).toHaveLength(MAX_PICKED);
	});

	it("picks nothing Clef was not asked about", () => {
		expect(picked(named("a"), {})).toEqual([]);
	});
});

describe("repositoryQuestions", () => {
	it("asks all seven of a repository with their commits and source code", () => {
		const asked = repositoryQuestions.render({ code: code() });

		expect(Object.keys(asked)).toEqual([
			QUESTION.complexity,
			QUESTION.commits,
			QUESTION.docs,
			QUESTION.structure,
			QUESTION.testing,
			QUESTION.errorHandling,
			QUESTION.security,
		]);
		expect(asked[QUESTION.complexity]?.criteria).toEqual(COMPLEXITY);
		expect(asked[QUESTION.commits]?.criteria).toEqual(COMMIT_STREAM);
		expect(asked[QUESTION.docs]?.criteria).toEqual(DOCS);
		expect(asked[QUESTION.structure]?.criteria).toEqual(STRUCTURE);
		expect(asked[QUESTION.testing]?.criteria).toEqual(TESTING);
		expect(asked[QUESTION.errorHandling]?.criteria).toEqual(ERROR_HANDLING);
		expect(asked[QUESTION.security]?.criteria).toEqual(SECURITY);
		expect(asked[QUESTION.commits]?.instructions).toContain("commits (# Their commits) build");
		expect(asked[QUESTION.security]?.instructions).toContain("(# Source files)");
	});

	it("asks of their commits only when they made some there, and of errors only with code", () => {
		const asked = repositoryQuestions.render({ code: code({ commits: [], sources: [] }) });

		// Security still: a secret committed shows without any code.
		expect(Object.keys(asked)).toEqual([
			QUESTION.complexity,
			QUESTION.docs,
			QUESTION.structure,
			QUESTION.testing,
			QUESTION.security,
		]);
	});
});

describe("pullRequestQuestions", () => {
	it("asks the kind of each pull request, numbered as the text numbers them", () => {
		const asked = pullRequestQuestions.render({
			pullRequests: [pullRequest(), pullRequest({ title: "Add a guide" })],
		});

		expect(Object.keys(asked)).toEqual([QUESTION.kind(1), QUESTION.kind(2)]);
		expect(asked["kind-2"]?.criteria).toEqual(PULL_REQUEST_KIND);
		expect(asked["kind-2"]?.instructions).toMatch(/^Pull request 2 \(# Their pull requests\): /);
	});

	it("asks nothing with no pull request", () => {
		expect(pullRequestQuestions.render({ pullRequests: [] })).toEqual({});
	});
});
