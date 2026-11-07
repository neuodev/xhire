import { buildAskedQuestion, buildEvidence, buildSection, buildSolution } from "@test/technical";
import { describe, expect, it } from "vitest";

import { buildScorecard } from "@/interview/technical/scorecard";

describe("buildScorecard", () => {
	it("shows the score, what it came from, and each question beside what the interviewer heard", () => {
		const printed = buildScorecard(
			{
				understanding: { accurate: 0.88, partial: 0.12 },
				"question-1": { matches: 1 },
				independence: { nudged: 1 },
			},
			buildEvidence(),
		).print();

		expect(printed).toContain("**Score:** 94.0");
		expect(printed).toContain("**Confidence:** 0.20");
		expect(printed).toContain("**Independence:** `nudged` 100%");
		expect(printed).toContain("### understanding");
		expect(printed).toContain("`accurate` 88%, `partial` 12%");
		expect(printed).toContain(
			"**Asked:** What happens to the tokens after an hour with no requests?",
		);
		expect(printed).toContain("**Truth:** Tokens grow by the gap times the rate, with no cap.");
		expect(printed).toContain("**Clef:** `matches` 100%");
		expect(printed).toContain("**Interviewer:** Saw that nothing caps them.");
		expect(printed).toContain("shown: Sees that nothing caps the tokens.");
	});

	it("shows each solution beside what the interviewer judged of it", () => {
		const printed = buildScorecard(
			{},
			buildEvidence({
				solutions: [
					buildSolution(),
					buildSolution({
						approach: "optimized",
						time: "O(n)",
						space: null,
						status: "incomplete",
						notes: "Missed duplicates.",
					}),
					buildSolution({ approach: "optimized", time: null, space: null, status: null }),
				],
			}),
		).print();

		expect(printed).toContain("**Score:** none");
		expect(printed).toContain("### naive, in python");
		expect(printed).toContain("**Interviewer:** O(n^2) time, O(1) space, working");
		expect(printed).toContain("**Interviewer:** O(n) time, incomplete. Missed duplicates.");
		expect(printed).toContain("**Interviewer:** (nothing judged)");
		expect(printed).toContain("def two_sum(nums, target):");
	});

	it("says so for a question with no recap yet, and none heard, and for what Clef was not asked", () => {
		const unfinished = buildAskedQuestion({
			status: "in-progress",
			endedAt: null,
			recap: null,
			heard: null,
		});
		const printed = buildScorecard(
			{},
			buildEvidence({
				sections: [buildSection({ name: "code-reading", questions: [unfinished] })],
			}),
		).print();

		expect(printed).toContain("**Interviewer:** (no recap)");
		expect(printed).toContain("**Clef:** (not asked)");
		expect(printed).toContain("**Independence:** (not asked)");
	});
});
