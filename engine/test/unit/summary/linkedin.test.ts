import { describe, expect, it } from "vitest";

import { type LinkedinSummarySources, renderLinkedinSummaryMessage } from "@/summary/linkedin";

/** What the LinkedIn's summary reads: a gap, the timeline's answer, and one recommendation's. */
const SOURCES: LinkedinSummarySources = {
	clefPrompt: "# Job\n\nSenior Backend Engineer",
	clefQuestions: {
		"timeline-match": {
			type: "choice",
			instructions: "Do the employers and dates agree with the CV?",
			criteria: { consistent: "They agree.", conflicting: "They conflict." },
		},
		"relationship-1": {
			type: "choice",
			instructions: "Recommendation 1: who was its writer to the candidate?",
			criteria: { "managed-directly": "Their manager.", teammate: "A teammate." },
		},
		"quality-1": {
			type: "choice",
			instructions: "Recommendation 1: how specific is it?",
			criteria: { specific: "Specific.", generic: "Generic." },
		},
	},
	clefAnswers: { "timeline-match": { consistent: 0.9, conflicting: 0.1 } },
	recommendationAnswers: [
		{ relationship: { "managed-directly": 0.8, teammate: 0.2 }, quality: null },
	],
	flags: [{ flag: "gap", details: { from: "2021-04", to: "2022-01", months: 9 } }],
};

describe("renderLinkedinSummaryMessage", () => {
	it("puts the text Clef read between tags, then the flags, then each finding", () => {
		const message = renderLinkedinSummaryMessage(SOURCES);

		expect(message).toContain(
			"# What the analysis read\n\n<sources>\n# Job\n\nSenior Backend Engineer\n</sources>",
		);
		expect(message).toContain(
			"# What the analysis measured of the LinkedIn\n\n- gap: from 2021-04, to 2022-01, months 9",
		);
		expect(message).toContain(
			"- Do the employers and dates agree with the CV?\n  Answer: consistent, 90% likely. They agree.",
		);
	});

	it("lists each recommendation's answers under the question it was asked by, leaving out one not given", () => {
		const message = renderLinkedinSummaryMessage(SOURCES);

		expect(message).toContain(
			"- Recommendation 1: who was its writer to the candidate?\n  Answer: managed-directly, 80% likely. Their manager.",
		);
		expect(message).not.toContain("how specific is it?");
	});

	it("says when our code raised no flag, and a flag with no details", () => {
		expect(renderLinkedinSummaryMessage({ ...SOURCES, flags: [] })).toContain(
			"# What the analysis measured of the LinkedIn\n\n(no flags)",
		);
		const noPhoto = renderLinkedinSummaryMessage({
			...SOURCES,
			flags: [{ flag: "no-photo", details: {} }],
		});
		expect(noPhoto).toContain("- no-photo: no details");
	});
});
