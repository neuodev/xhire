import { repository } from "@test/github/fixtures";
import { describe, expect, it } from "vitest";

import { MAX_PICKED, PICK } from "@/github/criteria";
import { picked, pickQuestions, QUESTION } from "@/github/questions";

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
