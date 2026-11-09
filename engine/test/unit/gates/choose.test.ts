import { ApplicationIdSchema, fraction, points } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { type Candidate, decideWhoAdvances, isRankable } from "@/gates/choose";

/** The moment these tests decide at, in ms since the epoch. */
const NOW = 1_000_000_000_000;

/** One day, in ms. */
const DAY_MS = 86_400_000;

/** Application ids in the order they sort. */
const FIRST = ApplicationIdSchema.parse("00000000-0000-4000-8000-000000000001");
const SECOND = ApplicationIdSchema.parse("00000000-0000-4000-8000-000000000002");
const THIRD = ApplicationIdSchema.parse("00000000-0000-4000-8000-000000000003");

/** A candidate at the screening gate with this analysis score, who has just finished. */
function candidate(id: Candidate["id"], score: number | null, confidence = 1): Candidate {
	return { id, resultByStage: { analysis: result(score, confidence) }, finishedAt: NOW };
}

/** A stage's saved result with this score, in points. */
function result(score: number | null, confidence: number) {
	return {
		score: score === null ? null : points(score).units,
		confidence: fraction(confidence).units,
		flags: [],
	};
}

/** Decides at the screening gate, with nothing arriving unless a test says so. */
function choose(candidates: readonly Candidate[], placesToFill: number, moreArrivingCount = 0) {
	return decideWhoAdvances({
		gate: "screening",
		candidates,
		placesToFill,
		moreArrivingCount,
		now: NOW,
	});
}

describe("decideWhoAdvances", () => {
	it("gives the places to the best, and the rest wait for one", () => {
		const choices = choose([candidate(FIRST, 50), candidate(SECOND, 90), candidate(THIRD, 70)], 1);

		expect(choices).toEqual([
			{ id: SECOND, action: "advance", reason: "chosen" },
			{ id: THIRD, action: "wait", reason: "no-place" },
			{ id: FIRST, action: "wait", reason: "no-place" },
		]);
	});

	it("advances nobody with no places", () => {
		expect(choose([candidate(FIRST, 90)], 0)).toEqual([
			{ id: FIRST, action: "wait", reason: "no-place" },
		]);
	});

	it("breaks a tie by who finished first", () => {
		const earlier = { ...candidate(SECOND, 80), finishedAt: NOW - 1 };

		expect(choose([candidate(FIRST, 80), earlier], 1).at(0)?.id).toBe(SECOND);
	});

	it("breaks a tie of both by the application id, in any order", () => {
		expect(choose([candidate(SECOND, 80), candidate(FIRST, 80)], 1).at(0)?.id).toBe(FIRST);
		expect(choose([candidate(FIRST, 80), candidate(SECOND, 80)], 1).at(0)?.id).toBe(FIRST);
	});

	it("holds a flagged candidate back, whatever they scored", () => {
		const flagged: Candidate = {
			id: FIRST,
			resultByStage: { analysis: { ...result(95, 1), flags: ["empty-github"] } },
			finishedAt: NOW,
		};

		expect(choose([flagged], 1)).toEqual([{ id: FIRST, action: "wait", reason: "flagged" }]);
	});

	it("holds back a candidate with no score", () => {
		expect(choose([candidate(FIRST, null, 0)], 1)).toEqual([
			{ id: FIRST, action: "wait", reason: "no-score" },
		]);
	});

	it("holds back a candidate under the floor", () => {
		expect(choose([candidate(FIRST, 39.99)], 1)).toEqual([
			{ id: FIRST, action: "wait", reason: "below-floor" },
		]);
	});

	it("reads the floor on the latest stage, so a strong CV cannot cover a bad interview", () => {
		const weak: Candidate = {
			id: FIRST,
			resultByStage: {
				analysis: result(100, 1),
				screening: result(39, 1),
			},
			finishedAt: NOW,
		};

		expect(
			decideWhoAdvances({
				gate: "assessment",
				candidates: [weak],
				placesToFill: 1,
				moreArrivingCount: 0,
				now: NOW,
			}),
		).toEqual([{ id: FIRST, action: "wait", reason: "below-floor" }]);
	});

	it("holds back a candidate with too little confidence", () => {
		expect(choose([candidate(FIRST, 90, 0.39)], 1)).toEqual([
			{ id: FIRST, action: "wait", reason: "low-confidence" },
		]);
	});

	it("lets through a candidate exactly at both limits", () => {
		expect(choose([candidate(FIRST, 40, 0.4)], 1)).toEqual([
			{ id: FIRST, action: "advance", reason: "chosen" },
		]);
	});

	it("gathers while too few are waiting and more are on their way", () => {
		const choices = choose(
			[candidate(FIRST, 90), candidate(SECOND, 80), candidate(THIRD, 70)],
			2,
			1,
		);

		expect(choices.map(({ reason }) => reason)).toEqual([
			"needs-more-candidates",
			"needs-more-candidates",
			"needs-more-candidates",
		]);
	});

	it("chooses with two candidates for each place, even with more on their way", () => {
		const choices = choose([candidate(FIRST, 90), candidate(SECOND, 80)], 1, 5);

		expect(choices.at(0)).toEqual({ id: FIRST, action: "advance", reason: "chosen" });
	});

	it("chooses from fewer once nothing more is on its way", () => {
		expect(choose([candidate(FIRST, 90)], 2, 0)).toEqual([
			{ id: FIRST, action: "advance", reason: "chosen" },
		]);
	});

	it("chooses from fewer once someone has waited 5 days", () => {
		const waited = { ...candidate(FIRST, 90), finishedAt: NOW - 5 * DAY_MS };

		expect(choose([waited], 2, 3)).toEqual([{ id: FIRST, action: "advance", reason: "chosen" }]);
	});

	it("keeps gathering just short of 5 days", () => {
		const waited = { ...candidate(FIRST, 90), finishedAt: NOW - 5 * DAY_MS + 1 };

		expect(choose([waited], 2, 3)).toEqual([
			{ id: FIRST, action: "wait", reason: "needs-more-candidates" },
		]);
	});

	it("does not count those who cannot be ranked towards the choice", () => {
		const choices = choose([candidate(FIRST, 90), candidate(SECOND, 10)], 1, 3);

		expect(choices).toEqual([
			{ id: FIRST, action: "wait", reason: "needs-more-candidates" },
			{ id: SECOND, action: "wait", reason: "below-floor" },
		]);
	});

	it("gives the same result in any order", () => {
		const candidates = [candidate(FIRST, 80), candidate(SECOND, 90), candidate(THIRD, 80)];

		expect(choose([...candidates].reverse(), 2)).toEqual(choose(candidates, 2));
	});
});

describe("isRankable", () => {
	it("says whether the gate could rank the candidate", () => {
		expect(isRankable({ gate: "screening", candidate: candidate(FIRST, 55, 0.8) })).toBe(true);
		expect(isRankable({ gate: "screening", candidate: candidate(FIRST, 39.9) })).toBe(false);
	});
});
