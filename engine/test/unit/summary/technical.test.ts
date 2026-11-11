import { brief } from "@test/linkedin";
import { describe, expect, it } from "vitest";

import { renderTechnicalSummaryMessage, type TechnicalSummarySources } from "@/summary/technical";

/** What the technical interview's summary reads: both halves judged, a finding each, and the measures. */
const SOURCES: TechnicalSummarySources = {
	clefQuestions: {
		assessmentReview: {
			understanding: {
				type: "choice",
				instructions: "Does the candidate understand what the lines really do?",
				criteria: { accurate: "Says what they do.", partial: "Misses a case." },
			},
		},
		dsaQuestion: {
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
	it("opens with the job, then what our code measured, then each half's findings", () => {
		const message = renderTechnicalSummaryMessage(brief, SOURCES);

		expect(message).toMatch(/^# Job\n\n.*\n\nRole: Senior Backend Engineer/);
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

	it("says when Clef found nothing about a half it was not asked about", () => {
		const message = renderTechnicalSummaryMessage(brief, {
			...SOURCES,
			clefQuestions: { ...SOURCES.clefQuestions, dsaQuestion: null },
			measures: { ...SOURCES.measures, handover: false },
		});

		expect(message).toContain("- Moved on to the DSA question: no.");
		expect(message).toContain("# What the analysis found about the DSA question\n\n(nothing)");
	});
});
