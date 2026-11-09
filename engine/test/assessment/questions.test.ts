import { submission } from "@test/assessment/fixtures";
import { MAX_CHECKS } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { ARCHITECTURE, RUBRIC } from "@/assessment/criteria";
import { QUESTIONS } from "@/assessment/questions";
import { SECURITY } from "@/github/criteria";

/** The questions on the code, after the rubric's. */
const CODE = ["security", "testing", "structure", "error-handling", "docs", "architecture"];

/** The questions on the history. */
const HISTORY = ["commits", "pull-requests", "issues"];

describe("QUESTIONS", () => {
	it("asks one question a rubric check, judged from everything, then the code and history", () => {
		const asked = QUESTIONS.render(submission());

		expect(Object.keys(asked)).toEqual(["rubric-1", "rubric-2", ...CODE, ...HISTORY]);
		expect(asked["rubric-2"]?.instructions).toMatch(
			/^Does the submission meet rubric check 2, "Refills at 1 token a second\."\? /,
		);
		expect(asked["rubric-2"]?.instructions).toContain("(# Assessment), its tree (# Tree)");
		expect(asked["rubric-2"]?.instructions).toContain("its history (# Commits");
		expect(asked["rubric-2"]?.criteria).toEqual(RUBRIC);
		expect(asked.security?.criteria).toEqual(SECURITY);
		expect(asked.architecture?.criteria).toEqual(ARCHITECTURE);
		expect(asked["pull-requests"]?.instructions).toContain("(# Pull requests)");
	});

	it("asks of the history only what there is", () => {
		const noIssues = { latest: [], total: 0, closedCount: 0 };
		const silent = submission({
			commits: { latest: [], total: 0 },
			pullRequests: { latest: [], total: 0, mergedCount: 0 },
			issues: noIssues,
		});

		expect(Object.keys(QUESTIONS.render(silent))).toEqual(["rubric-1", "rubric-2", ...CODE]);
		expect(Object.keys(QUESTIONS.render(submission({ issues: noIssues })))).toEqual([
			"rubric-1",
			"rubric-2",
			...CODE,
			"commits",
			"pull-requests",
		]);
	});

	it("asks a full rubric's 25 checks and every other question within Clef's 64", () => {
		const rubric = Array.from({ length: MAX_CHECKS }, (_, i) => `Check ${i + 1}.`);

		expect(Object.keys(QUESTIONS.render(submission({ rubric })))).toHaveLength(
			MAX_CHECKS + CODE.length + HISTORY.length,
		);
	});
});
