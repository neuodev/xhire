import {
	buildAskedQuestion,
	buildEvidence,
	buildPendingQuestion,
	buildSection,
	buildSolution,
	TWO_SUM,
} from "@test/technical";
import { describe, expect, it } from "vitest";

import {
	buildSummary,
	canJudgeCoding,
	canJudgeReview,
	findSkipReason,
	isAsked,
	listWeighed,
	renderCodingState,
	renderReviewState,
} from "@/interview/technical/state";

/** A review in which no question was ever started. */
const UNSTARTED = [buildSection({ name: "code-reading", questions: [buildPendingQuestion()] })];

/** Calls with nothing said in either half. */
const SILENT = { review: [[]], coding: [] };

describe("isAsked", () => {
	it("counts a question once it started, done or skipped, and not one that never began", () => {
		expect(isAsked(buildAskedQuestion())).toBe(true);
		expect(isAsked(buildAskedQuestion({ status: "skipped" }))).toBe(true);
		expect(isAsked(buildPendingQuestion())).toBe(false);
		expect(isAsked(buildPendingQuestion({ status: "skipped" }))).toBe(false);
	});
});

describe("listWeighed", () => {
	it("lists the questions started that hold a truth, in the plan's order", () => {
		const first = buildAskedQuestion({ question: "First?" });
		const spoken = buildAskedQuestion({ question: "Spoken?", truth: null });
		const pending = buildPendingQuestion({ question: "Pending?" });
		const started = buildAskedQuestion({
			question: "Started?",
			status: "in-progress",
			endedAt: null,
		});

		const weighed = listWeighed([
			buildSection({ name: "code-reading", questions: [first, spoken, pending] }),
			buildSection({ name: "weak-spots", questions: [started], position: 1 }),
		]);

		expect(weighed.map((question) => question.question)).toEqual(["First?", "Started?"]);
	});
});

describe("canJudgeReview", () => {
	it("judges a review with a question done and something said", () => {
		expect(canJudgeReview(buildEvidence())).toBe(true);
	});

	it("judges a review whose every question the candidate skipped, so skipping scores low", () => {
		const skipped = [
			buildSection({
				name: "code-reading",
				questions: [buildAskedQuestion({ status: "skipped" })],
			}),
		];

		expect(canJudgeReview(buildEvidence({ sections: skipped }))).toBe(true);
	});

	it("does not judge a review with nothing said, or no question asked", () => {
		expect(canJudgeReview(buildEvidence({ calls: SILENT }))).toBe(false);
		expect(canJudgeReview(buildEvidence({ sections: UNSTARTED }))).toBe(false);
	});
});

describe("canJudgeCoding", () => {
	it("judges a coding half with a solution saved, even with nothing said", () => {
		expect(canJudgeCoding(buildEvidence({ calls: SILENT }))).toBe(true);
	});

	it("judges a coding half where the candidate thought aloud, with no solution", () => {
		expect(canJudgeCoding(buildEvidence({ solutions: [] }))).toBe(true);
	});

	it("does not judge a coding half where only the interviewer spoke", () => {
		const evidence = buildEvidence({
			solutions: [],
			calls: { review: [], coding: [["Interviewer: Here is the question."]] },
		});

		expect(canJudgeCoding(evidence)).toBe(false);
	});

	it("does not judge a coding half the job asks no question for", () => {
		expect(canJudgeCoding(buildEvidence({ question: null }))).toBe(false);
	});
});

describe("findSkipReason", () => {
	it("skips nothing with a half to judge", () => {
		expect(findSkipReason(buildEvidence())).toBeNull();
	});

	it("says no-transcript for a review question done with nothing said, and no coding half", () => {
		const evidence = buildEvidence({ calls: SILENT, solutions: [] });

		expect(findSkipReason(evidence)).toBe("no-transcript");
	});

	it("says no-half-judged when the call reached neither half", () => {
		const evidence = buildEvidence({ sections: UNSTARTED, calls: SILENT, solutions: [] });

		expect(findSkipReason(evidence)).toBe("no-half-judged");
	});
});

describe("buildSummary", () => {
	it("measures how the interview went", () => {
		const evidence = buildEvidence({
			sections: [
				buildSection({
					name: "code-reading",
					questions: [
						buildAskedQuestion(),
						buildPendingQuestion(),
						buildPendingQuestion({ priority: "if-time" }),
					],
				}),
			],
			solutions: [buildSolution(), buildSolution({ approach: "optimized" })],
			transcripts: { read: 2, lost: 1 },
		});

		expect(buildSummary(evidence, "out-of-time")).toEqual({
			reason: "out-of-time",
			must: { done: 1, total: 2 },
			handover: true,
			approaches: ["naive", "optimized"],
			talkedMs: 60_000,
			transcripts: { read: 2, lost: 1 },
		});
	});
});

describe("renderReviewState", () => {
	it("holds the job, the assessment, each question with its lines and truth, the notes and the review's calls", () => {
		const text = renderReviewState(buildEvidence());

		expect(text).toContain("Role: Backend Engineer");
		expect(text).toContain("Build a rate limiter.");
		expect(text).toContain("### done: What happens to the tokens after an hour with no requests?");
		expect(text).toContain("What its lines really do: Tokens grow by the gap times the rate");
		expect(text).toContain("src/limiter.ts:1-3\n   1 | export function refill(bucket, now) {");
		expect(text).toContain("   3 |   bucket.tokens += gap * bucket.rate;");
		expect(text).not.toContain("   4 |");
		expect(text).toContain("- Went quiet on the cap.");
		expect(text).toContain("## Call 1\n\nInterviewer: What happens after an hour?");
		expect(text).not.toContain("hash map");
	});

	it("says so for a question that shows no code, or a file not in the repository", () => {
		const text = renderReviewState(buildEvidence({ files: {} }));

		expect(text).toContain("(no code shown)");
		expect(text).toContain("What its lines really do: (nothing to weigh against)");
		expect(text).toContain("src/limiter.ts:1-3 (not in the repository)");
	});

	it("leaves the interviewer's own verdicts out", () => {
		const text = renderReviewState(buildEvidence());

		expect(text).not.toContain("Saw that nothing caps them.");
	});

	it("reads no instructions as none", () => {
		expect(renderReviewState(buildEvidence({ instructions: null }))).toContain("(none)");
	});
});

describe("renderCodingState", () => {
	it("holds the question, the reference in their language, their code, and the coding half's calls", () => {
		const text = renderCodingState({ ...buildEvidence(), question: TWO_SUM });

		expect(text).toContain("Title: Two Sum\nDifficulty: easy");
		expect(text).toContain("def two_sum(nums, target): ...");
		expect(text).not.toContain("int[] twoSum");
		expect(text).toContain("## naive, in python\n\ndef two_sum(nums, target):");
		expect(text).toContain("## Call 1\n\nCandidate: Two loops first, then a hash map.");
		expect(text).not.toContain("What happens after an hour?");
	});

	it("leaves the interviewer's own verdicts on a solution out", () => {
		const text = renderCodingState({
			...buildEvidence({ solutions: [buildSolution({ notes: "Missed duplicates." })] }),
			question: TWO_SUM,
		});

		expect(text).not.toContain("O(n^2)");
		expect(text).not.toContain("Missed duplicates.");
	});

	it("says so with no reference solution and none saved", () => {
		const text = renderCodingState({
			...buildEvidence({ solutions: [] }),
			question: { ...TWO_SUM, solution: null },
		});

		expect(text).toContain("(none saved)");
		expect(text).toMatch(/# Reference solution[\s\S]*\(none\)/);
	});
});
