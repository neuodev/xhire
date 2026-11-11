import { describe, expect, it } from "vitest";

import { renderTechnicalSummaryMessage, type TechnicalSummarySources } from "@/summary/technical";

/** What the technical interview's summary reads: both halves judged, a finding each, and the measures. */
const SOURCES: TechnicalSummarySources = {
	assessmentReview: {
		clefPrompt: "# Transcript\n\n## Call 1\n\nThe limiter refills per key.",
		clefQuestions: {
			understanding: {
				type: "choice",
				instructions: "Does the candidate understand what the lines really do?",
				criteria: { accurate: "Says what they do.", partial: "Misses a case." },
			},
		},
	},
	dsaQuestion: {
		clefPrompt: "# Transcript\n\n## Call 1\n\nA sliding window.\n\n## Call 2\n\nNow in O(n).",
		clefQuestions: {
			correct: {
				type: "choice",
				instructions: "Does the solution solve the question?",
				criteria: { yes: "Every case passes.", no: "A case fails." },
			},
		},
	},
	clefAnswers: {
		understanding: { accurate: 0.75, partial: 0.25 },
		correct: { yes: 0.9, no: 0.1 },
	},
	measures: {
		reason: "covered",
		must: { done: 3, total: 3 },
		talkedMs: 2_460_000,
		transcripts: { read: 2, lost: 1 },
		handover: true,
		approaches: ["naive", "optimized"],
	},
};

describe("renderTechnicalSummaryMessage", () => {
	it("puts each text Clef read between tags, then what our code measured, then each half's findings", () => {
		const message = renderTechnicalSummaryMessage(SOURCES);

		expect(message).toContain(
			"# What the analysis read of the assessment review\n\n<sources>\n# Transcript\n\n## Call 1\n\nThe limiter refills per key.\n</sources>",
		);
		expect(message).toContain(
			"# What the analysis read of the DSA question\n\n<sources>\n# Transcript\n\n## Call 1\n\nA sliding window.\n\n## Call 2\n\nNow in O(n).\n</sources>",
		);
		expect(message).toContain(
			[
				"# What the analysis measured of the interview",
				"",
				"- Ended: covered.",
				"- Must questions: 3 of 3 done.",
				"- Moved on to the DSA question: yes.",
				"- Talked: 41 minutes.",
				"- Calls: 2 read, 1 left no transcript.",
			].join("\n"),
		);
		expect(message).toContain(
			"# What the analysis found about the assessment review\n\n- Does the candidate understand what the lines really do?\n  Answer: accurate, 75% likely. Says what they do.",
		);
		expect(message).toContain(
			"# What the analysis found about the DSA question\n\n- Does the solution solve the question?\n  Answer: yes, 90% likely. Every case passes.",
		);
	});

	it("says what the analysis read nothing of, and found nothing about", () => {
		const message = renderTechnicalSummaryMessage({
			...SOURCES,
			dsaQuestion: { clefPrompt: null, clefQuestions: null },
			clefAnswers: { understanding: { accurate: 0.75, partial: 0.25 } },
			measures: { ...SOURCES.measures, handover: false },
		});

		expect(message).toContain(
			"# What the analysis read of the DSA question\n\n<sources>\n(nothing: the call never reached this half, or nothing was said in it)\n</sources>",
		);
		expect(message).toContain("- Moved on to the DSA question: no.");
		expect(message).toContain("# What the analysis found about the DSA question\n\n(nothing)");
	});
});
