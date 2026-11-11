import { brief } from "@test/linkedin";
import { describe, expect, it } from "vitest";

import { renderScreeningSummaryMessage, type ScreeningSummarySources } from "@/summary/screening";

/** What the screening interview's summary reads: one finding, and what our code measured. */
const SOURCES: ScreeningSummarySources = {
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
	it("opens with the job, then what our code measured, then each finding", () => {
		const message = renderScreeningSummaryMessage(brief, SOURCES);

		expect(message).toMatch(/^# Job\n\n.*\n\nRole: Senior Backend Engineer/);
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
		expect(renderScreeningSummaryMessage(brief, { ...SOURCES, clefAnswers: {} })).toContain(
			"# What the analysis found about the interview\n\n(nothing)",
		);
	});
});
