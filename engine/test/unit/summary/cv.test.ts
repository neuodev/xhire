import { describe, expect, it } from "vitest";

import { SENIORITY } from "@/cv/criteria";
import { renderCvSummaryMessage } from "@/summary/cv";

describe("renderCvSummaryMessage", () => {
	it("puts the text Clef read between tags, then each finding with what its answer means", () => {
		const message = renderCvSummaryMessage({
			clefPrompt: "# Job\n\nSenior Backend Engineer",
			clefAnswers: { seniority: { senior: 0.8, mid: 0.2 } },
		});

		expect(message).toContain(
			"# What the analysis read\n\n<sources>\n# Job\n\nSenior Backend Engineer\n</sources>",
		);
		expect(message).toContain("# What the analysis found about the CV");
		expect(message).toContain("- What seniority does the candidate's recent work show?");
		expect(message).toContain(`  Answer: senior, 80% likely. ${SENIORITY.senior}`);
	});

	it("says when Clef found nothing", () => {
		expect(renderCvSummaryMessage({ clefPrompt: "# Job", clefAnswers: {} })).toContain(
			"# What the analysis found about the CV\n\n(nothing)",
		);
	});
});
