import { NOW, profile, recommendation, role } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { RELEVANCE } from "@/linkedin/criteria";
import { likeliest, scoreLinkedin, share, total, unscored } from "@/linkedin/score";

/** Clef's answers, all certain: one option per question at probability 1. */
const sure = (option: string) => ({ [option]: 1 });

/** Everything scoreLinkedin needs for a profile with no posts, comments or recommendations. */
const inputs = {
	posts: [],
	comments: [],
	recommendations: [],
	seniority: "senior" as const,
	flags: [],
	read: "the text Clef read",
	now: NOW,
};

describe("share", () => {
	it("weighs each option's share by Clef's probability: 0.6 × 75% + 0.4 × 100% = 85%", () => {
		expect(share({ "same-role-junior": 0.6, "same-role": 0.4 }, RELEVANCE)).toBeCloseTo(0.85);
	});

	it("refuses an option the spectrum does not have", () => {
		expect(() => share({ "made-up": 1 }, RELEVANCE)).toThrow("unknown option: made-up");
	});
});

describe("likeliest", () => {
	it("is the finding the recruiter reads", () => {
		expect(likeliest({ adjacent: 0.3, "same-role": 0.7 })).toBe("same-role");
		expect(() => likeliest({})).toThrow("no options");
	});
});

describe("total", () => {
	it("is the doc's worked example: 59.7 of 80 points is 75", () => {
		const criteria = [
			{ criterion: "experience-relevance", weight: 35, share: 0.8, finding: null },
			{ criterion: "accomplishments", weight: 20, share: 0.5, finding: null },
			{ criterion: "stability", weight: 15, share: 1, finding: null },
			{ criterion: "completeness", weight: 10, share: 4 / 6, finding: null },
			{ criterion: "recommendations", weight: 10, share: null, finding: null },
			{ criterion: "activity", weight: 10, share: null, finding: null },
		] as const;

		expect(total(criteria)).toBe(75);
	});

	it("gives no score under 50 points available", () => {
		expect(
			total([
				{ criterion: "experience-relevance", weight: 35, share: 1, finding: null },
				{ criterion: "stability", weight: 15, share: null, finding: null },
			]),
		).toBeNull();
	});
});

describe("scoreLinkedin", () => {
	it("scores every criterion it can read, and skips the others", () => {
		const { score, report } = scoreLinkedin({
			...inputs,
			profile: profile(),
			answers: {
				"experience-relevance": sure("same-role"),
				accomplishments: sure("some-outcomes"),
				photo: sure("professional"),
			},
		});

		expect(report.criteria).toEqual([
			{ criterion: "experience-relevance", weight: 35, share: 1, finding: "same-role" },
			{ criterion: "accomplishments", weight: 20, share: 0.6, finding: "some-outcomes" },
			// Fawry 36 months, Paymob 58 (current): the median is 47.
			{ criterion: "stability", weight: 15, share: 1, finding: "36-months-or-more" },
			{ criterion: "completeness", weight: 10, share: 1, finding: "6-of-6" },
			{ criterion: "recommendations", weight: 10, share: null, finding: null },
			{ criterion: "activity", weight: 10, share: null, finding: null },
		]);
		// 35 + 12 + 15 + 10 = 72 of 80 points: 90.
		expect(score).toBe(90);
		expect(report).toMatchObject({ silence: null, flags: [], read: "the text Clef read" });
	});

	it("puts stability in its band: a 12- and 17-month stint is a median of 14.5, 25%", () => {
		const { report } = scoreLinkedin({
			...inputs,
			profile: profile({
				positions: [role("A", "2022-01", "2022-12"), role("B", "2023-01", "2024-05")],
			}),
			answers: { "experience-relevance": sure("adjacent"), accomplishments: sure("duties") },
		});

		expect(report.criteria).toContainEqual({
			criterion: "stability",
			weight: 15,
			share: 0.25,
			finding: "9-to-14-months",
		});
	});

	it("weighs recommendations by relationship and quality, closing the gap: 60%, then 84%", () => {
		const { report } = scoreLinkedin({
			...inputs,
			profile: profile(),
			recommendations: [recommendation("Mona"), recommendation("Omar")],
			answers: {
				"experience-relevance": sure("same-role"),
				accomplishments: sure("duties"),
				"relationship-1": sure("teammate"),
				"quality-1": sure("relevant"),
				"relationship-2": sure("teammate"),
				"quality-2": sure("relevant"),
			},
		});

		const criterion = report.criteria.find(({ criterion }) => criterion === "recommendations");
		expect(criterion?.share).toBeCloseTo(0.84);
		expect(criterion?.finding).toBe("2-recommendations");
		expect(report.recommendations).toEqual([
			{ writer: "Mona", relationship: "teammate", quality: "relevant", worth: 0.6 },
			{ writer: "Omar", relationship: "teammate", quality: "relevant", worth: 0.6 },
		]);
	});

	it("counts someone the candidate managed in full only for a lead role", () => {
		const managed = (seniority: "senior" | "lead") =>
			scoreLinkedin({
				...inputs,
				seniority,
				profile: profile(),
				recommendations: [recommendation("Mona")],
				answers: {
					"experience-relevance": sure("same-role"),
					accomplishments: sure("duties"),
					"relationship-1": sure("reported"),
					"quality-1": sure("relevant"),
				},
			}).report.recommendations.at(0)?.worth;

		expect(managed("senior")).toBe(0.6);
		expect(managed("lead")).toBe(1);
	});

	it("scores activity only when there is some", () => {
		const { report } = scoreLinkedin({
			...inputs,
			profile: profile(),
			posts: [{ text: "How we shard Postgres", postedAt: NOW }],
			answers: {
				"experience-relevance": sure("same-role"),
				accomplishments: sure("duties"),
				activity: { engaged: 0.5, expert: 0.5 },
			},
		});

		expect(report.criteria).toContainEqual({
			criterion: "activity",
			weight: 10,
			share: 0.8,
			finding: "engaged",
		});
	});

	it("flags a missing photo, and one Clef finds low-effort, with the flags code raised", () => {
		const answers = { "experience-relevance": sure("same-role"), accomplishments: sure("duties") };
		const silent = { flag: "silent-profile" as const, facts: {} };

		const none = scoreLinkedin({
			...inputs,
			flags: [silent],
			profile: profile({ photo: null }),
			answers,
		});
		const lowEffort = scoreLinkedin({
			...inputs,
			profile: profile(),
			answers: { ...answers, photo: { professional: 0.3, "low-effort": 0.7 } },
		});
		const unsent = scoreLinkedin({ ...inputs, profile: profile(), answers });

		expect(none.report.flags).toEqual([
			silent,
			{ flag: "low-effort-photo", facts: { photo: "none" } },
		]);
		expect(lowEffort.report.flags).toEqual([
			{ flag: "low-effort-photo", facts: { probability: 0.7 } },
		]);
		expect(unsent.report.flags).toEqual([]);
	});

	it("gives not enough signal for a profile with no experience: at most 30 points available", () => {
		const { score, report } = scoreLinkedin({
			...inputs,
			profile: profile({ positions: [] }),
			answers: {},
		});

		expect(score).toBeNull();
		expect(report.silence).toBe("too-little");
		expect(report.criteria.filter(({ share }) => share !== null)).toEqual([
			// Everything but a described role: 5 of 6.
			{ criterion: "completeness", weight: 10, share: 5 / 6, finding: "5-of-6" },
		]);
	});

	it("refuses to score without an answer it asked for", () => {
		expect(() => scoreLinkedin({ ...inputs, profile: profile(), answers: {} })).toThrow(
			"Clef's answers have no experience-relevance",
		);
	});
});

describe("unscored", () => {
	it("reports why there is no score, with nothing read", () => {
		expect(unscored("no-linkedin")).toEqual({
			score: null,
			report: {
				silence: "no-linkedin",
				criteria: [],
				flags: [],
				recommendations: [],
				answers: {},
				read: "",
			},
		});
	});
});
