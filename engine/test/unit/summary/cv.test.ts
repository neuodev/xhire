import { brief } from "@test/linkedin";
import { describe, expect, it } from "vitest";

import { SENIORITY } from "@/cv/criteria";
import { renderCvSummaryMessage } from "@/summary/cv";

describe("renderCvSummaryMessage", () => {
	it("opens with the job, then each finding with what its answer means", () => {
		const message = renderCvSummaryMessage(brief, {
			clefAnswers: { seniority: { senior: 0.8, mid: 0.2 } },
		});

		expect(message).toMatch(
			/^# Job\n\nThe job the candidate applied to\.\n\nRole: Senior Backend Engineer/,
		);
		expect(message).not.toContain("<sources>");
		expect(message).toContain("# What the analysis found about the CV");
		expect(message).toContain("- What seniority does the candidate's recent work show?");
		expect(message).toContain(`  Answer: senior, 80% likely. ${SENIORITY.senior}`);
	});

	it("says when Clef found nothing", () => {
		expect(renderCvSummaryMessage(brief, { clefAnswers: {} })).toContain(
			"# What the analysis found about the CV\n\n(nothing)",
		);
	});
});
