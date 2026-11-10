import { describe, expect, it } from "vitest";

import {
	type AssessmentSummarySources,
	renderAssessmentSummaryMessage,
} from "@/summary/assessment";

/** What the assessment's summary reads: a rubric check met, and what our code counted. */
const SOURCES: AssessmentSummarySources = {
	clefPrompt: "# Assessment\n\nBuild a rate limiter.",
	clefQuestions: {
		"rubric-1": {
			type: "choice",
			instructions: 'Does the submission meet rubric check 1, "Limits each key"?',
			criteria: { met: "Met.", "not-met": "Not met." },
		},
	},
	clefAnswers: { "rubric-1": { met: 0.9, "not-met": 0.1 } },
	counts: {
		files: { read: 18, unread: 2 },
		commits: { total: 34, conventional: { level: "most", commits: 10, conventional: 8 } },
		pullRequests: { total: 3, merged: 2 },
		issues: { total: 4, closed: 1 },
	},
};

describe("renderAssessmentSummaryMessage", () => {
	it("puts the text Clef read between tags, then what our code counted, then each finding", () => {
		const message = renderAssessmentSummaryMessage(SOURCES);

		expect(message).toContain(
			"# What the analysis read\n\n<sources>\n# Assessment\n\nBuild a rate limiter.\n</sources>",
		);
		expect(message).toContain(
			[
				"# What the analysis measured of the submission",
				"",
				"- Files: 18 read, 2 left out for room.",
				"- Commits: 34 on its default branch, conventional commits: most.",
				"- Pull requests: 2 of 3 merged.",
				"- Issues: 1 of 4 closed.",
			].join("\n"),
		);
		expect(message).toContain(
			'- Does the submission meet rubric check 1, "Limits each key"?\n  Answer: met, 90% likely. Met.',
		);
	});

	it("says when Clef found nothing", () => {
		expect(renderAssessmentSummaryMessage({ ...SOURCES, clefAnswers: {} })).toContain(
			"# What the analysis found about the submission\n\n(nothing)",
		);
	});
});
