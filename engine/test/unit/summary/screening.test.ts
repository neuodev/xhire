import { describe, expect, it } from "vitest";

import { renderScreeningSummaryMessage, type ScreeningSummarySources } from "@/summary/screening";

/** What the screening interview's summary reads: two calls, one finding, and what our code measured. */
const SOURCES: ScreeningSummarySources = {
	clefPrompt: "# Transcript\n\n## Call 1\n\nHello.\n\n## Call 2\n\nWhere were we?",
	clefQuestions: {
		experience: {
			type: "choice",
			instructions: "How real is the experience they describe?",
			criteria: { concrete: "Names systems and numbers.", vague: "Speaks in general." },
		},
	},
	clefAnswers: { experience: { concrete: 0.8, vague: 0.2 } },
	measures: {
		reason: "covered",
		must: { done: 2, total: 3 },
		talkedMs: 570_000,
		transcripts: { read: 2, lost: 1 },
	},
};

describe("renderScreeningSummaryMessage", () => {
	it("puts the text Clef read between tags, then what our code measured, then each finding", () => {
		const message = renderScreeningSummaryMessage(SOURCES);

		expect(message).toContain(
			"# What the analysis read\n\n<sources>\n# Transcript\n\n## Call 1\n\nHello.\n\n## Call 2\n\nWhere were we?\n</sources>",
		);
		expect(message).toContain(
			[
				"# What the analysis measured of the interview",
				"",
				"- Ended: covered.",
				"- Must questions: 2 of 3 done.",
				"- Talked: 10 minutes.",
				"- Calls: 2 read, 1 left no transcript.",
			].join("\n"),
		);
		expect(message).toContain(
			"- How real is the experience they describe?\n  Answer: concrete, 80% likely. Names systems and numbers.",
		);
	});

	it("says when Clef found nothing", () => {
		expect(renderScreeningSummaryMessage({ ...SOURCES, clefAnswers: {} })).toContain(
			"# What the analysis found about the interview\n\n(nothing)",
		);
	});
});
