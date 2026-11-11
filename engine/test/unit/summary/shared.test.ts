import { check } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	buildSummarySchema,
	finding,
	listFindings,
	SUMMARY_LANGUAGE,
	summaryRevision,
} from "@/summary/shared";

/** Two questions Clef was asked, as cv/questions.ts renders them. */
const QUESTIONS = {
	seniority: {
		type: "choice",
		instructions: "What seniority does the candidate's recent work show?",
		criteria: { mid: "Owns features.", senior: "Owns large pieces of work." },
	},
	gap: {
		type: "choice",
		instructions: "What is the longest stretch the CV leaves uncovered?",
		criteria: { none: "No gap." },
	},
} as const;

describe("listFindings", () => {
	it("gives each question's likeliest answer, with what it means, in the order asked", () => {
		const answers = { gap: { none: 1 }, seniority: { mid: 0.2, senior: 0.8 } };

		expect(listFindings(QUESTIONS, answers)).toEqual([
			{
				question: "What seniority does the candidate's recent work show?",
				option: "senior",
				probability: 0.8,
				meaning: "Owns large pieces of work.",
			},
			{
				question: "What is the longest stretch the CV leaves uncovered?",
				option: "none",
				probability: 1,
				meaning: "No gap.",
			},
		]);
	});

	it("leaves out a question Clef gave no answer, or an answer with no options", () => {
		expect(listFindings(QUESTIONS, { seniority: {} })).toEqual([]);
	});

	it("lists nothing when the questions were not kept", () => {
		expect(listFindings(null, { seniority: { senior: 1 } })).toEqual([]);
	});

	it("says so of an answer its question does not describe", () => {
		const [found] = listFindings(QUESTIONS, { gap: { "short-gap": 1 } });
		if (found === undefined) throw new Error("The gap's answer should be found");

		expect(finding.render(found)).toBe(
			"- What is the longest stretch the CV leaves uncovered?\n  Answer: short-gap, 100% likely. (not described)",
		);
	});
});

describe("finding", () => {
	it("shows the likeliest answer as a whole percent", () => {
		expect(
			finding.render({
				question: "What seniority?",
				option: "senior",
				probability: 0.666,
				meaning: "Owns large pieces of work.",
			}),
		).toBe("- What seniority?\n  Answer: senior, 67% likely. Owns large pieces of work.");
	});
});

describe("buildSummarySchema", () => {
	it("asks every summary's checks, then the stage's own", () => {
		const schema = buildSummarySchema({ dated: check("Are the dates the CV's?") });

		expect(Object.keys(schema.shape.checks.shape)).toEqual([
			"agrees",
			"relevant",
			"grounded",
			"hedged",
			"matched",
			"dated",
		]);
	});

	it("asks for the summary in the language SUMMARY_LANGUAGE names", () => {
		const schema = buildSummarySchema({});

		expect(SUMMARY_LANGUAGE).toBe("both");
		expect(Object.keys(schema.shape.summary.shape)).toEqual(["en", "ar"]);
	});
});

describe("summaryRevision", () => {
	it("lists the rules the last summary broke, and asks for the whole answer again", () => {
		const message = summaryRevision.render({
			failed: [{ key: "agrees", rationale: "It calls them mid." }],
		});

		expect(message).toContain("# Your last summary broke these rules");
		expect(message).toContain("- agrees: It calls them mid.");
		expect(message).toContain("Write the whole answer again.");
	});
});
