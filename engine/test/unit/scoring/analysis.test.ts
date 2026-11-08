import { plainScore } from "@test/scores";
import type { CvReport, GithubReport, LinkedinReport } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { type AnalysisReports, scoreAnalysis as scoreReports } from "@/scoring/analysis";

/** The candidate's score, in ordinary decimals. */
function scoreAnalysis(reports: AnalysisReports) {
	return plainScore(scoreReports(reports));
}

/** A CV with nothing to report. */
const NO_CV: CvReport = { skipped: "empty", answers: {}, prompt: null };

/** A LinkedIn we could not read: nothing answered, and not known to be empty. */
const NO_LINKEDIN: LinkedinReport = {
	skipped: "unreadable",
	flags: [],
	recommendations: [],
	answers: {},
	prompt: null,
};

/** A GitHub read, with a repository whose questions went unanswered: not empty. */
const NO_GITHUB: GithubReport = {
	skipped: null,
	activity: null,
	pick: null,
	repositories: [buildRepository({})],
	openSource: null,
};

/** Nothing read of the candidate, for a senior job. */
const NOTHING: AnalysisReports = {
	cv: NO_CV,
	linkedin: NO_LINKEDIN,
	github: NO_GITHUB,
	seniority: "senior",
};

/** What the whole rubric weighs. */
const ALL_WEIGHTS = 100;

/** A repository read closely, with these answers. */
function buildRepository(answers: GithubReport["repositories"][number]["answers"]) {
	return {
		name: "api",
		url: "https://github.com/a/api",
		summary: {
			files: 1,
			sourceFiles: 1,
			testFiles: 0,
			docsFiles: 0,
			ci: [],
			secrets: [],
			dependencyUpdates: false,
			securityPolicy: false,
			truncated: false,
		},
		conventional: { level: "too-few" as const, commits: 0, conventional: 0 },
		commits: 0,
		answers,
		prompt: null,
	};
}

/** The reports with these CV answers, and nothing else read. */
function buildCvReports(answers: CvReport["answers"]): AnalysisReports {
	return { ...NOTHING, cv: { skipped: null, answers, prompt: null } };
}

describe("scoreAnalysis", () => {
	it("has no score, and no confidence, when nothing could be read of the candidate", () => {
		expect(scoreAnalysis(NOTHING)).toEqual({ score: null, confidence: 0, parts: [], flags: [] });
	});

	const CV_ANSWERS = { "experience-relevance": { "same-role": 1 } };

	it.each([
		["none given", { ...NO_GITHUB, skipped: "no-github" as const, repositories: [] }],
		[
			"a username naming no user",
			{ ...NO_GITHUB, skipped: "unreadable" as const, repositories: [] },
		],
		["read, with no repository worth reading", { ...NO_GITHUB, repositories: [] }],
	])("scores 0 and flags a GitHub that is empty: %s", (_, github) => {
		const scored = scoreAnalysis({ ...buildCvReports(CV_ANSWERS), github });

		expect(scored.flags).toEqual(["empty-github"]);
		expect(scored.score).toBe(0);
		expect(scored.confidence).toBeCloseTo(20 / ALL_WEIGHTS);
	});

	it.each([
		["none given", { ...NO_LINKEDIN, skipped: "no-linkedin" as const }],
		[
			"read, with no position or school",
			{ ...NO_LINKEDIN, skipped: null, flags: [{ flag: "empty-profile" as const, details: {} }] },
		],
	])("scores 0 and flags a LinkedIn that is empty: %s", (_, linkedin) => {
		const scored = scoreAnalysis({ ...buildCvReports(CV_ANSWERS), linkedin });

		expect(scored.flags).toEqual(["empty-linkedin"]);
		expect(scored.score).toBe(0);
	});

	it("raises both flags for both empty, and none for a LinkedIn merely silent", () => {
		const empty = { flag: "empty-profile" as const, details: {} };
		const both = scoreAnalysis({
			...NOTHING,
			linkedin: { ...NO_LINKEDIN, skipped: null, flags: [empty] },
			github: { ...NO_GITHUB, repositories: [] },
		});
		const silent = { flag: "silent-profile" as const, details: {} };
		const quiet = scoreAnalysis({
			...buildCvReports(CV_ANSWERS),
			linkedin: { ...NO_LINKEDIN, skipped: null, flags: [silent] },
		});

		expect(both.flags).toEqual(["empty-github", "empty-linkedin"]);
		expect(quiet.flags).toEqual([]);
		expect(quiet.score).toBe(100);
	});

	it("is worth what the answer makes likely", () => {
		const { score, parts } = scoreAnalysis(
			buildCvReports({ "experience-relevance": { "same-role": 0.8, adjacent: 0.2 } }),
		);

		expect(parts).toEqual([
			{ id: "experience-relevance", weight: 20, value: expect.closeTo(0.94) },
		]);
		expect(score).toBeCloseTo(94);
	});

	it("lowers the confidence, not the score, for what is missing", () => {
		const { score, confidence } = scoreAnalysis(
			buildCvReports({ "experience-relevance": { "same-role": 1 } }),
		);

		expect(score).toBe(100);
		expect(confidence).toBeCloseTo(20 / ALL_WEIGHTS);
	});

	it("weighs each question by its weight", () => {
		const { score } = scoreAnalysis(
			buildCvReports({
				"experience-relevance": { "same-role": 1 },
				accomplishments: { "titles-only": 1 },
			}),
		);

		expect(score).toBeCloseTo((100 * 20) / (20 + 8));
	});

	it("takes an option that says nothing as halfway, neither for them nor against them", () => {
		const { score, parts, confidence } = scoreAnalysis(
			buildCvReports({ growth: { "too-few-roles": 0.5, strong: 0.3, flat: 0.2 } }),
		);

		expect(parts).toEqual([{ id: "growth", weight: 7, value: expect.closeTo(0.63) }]);
		expect(score).toBeCloseTo(63);
		expect(confidence).toBeCloseTo(7 / ALL_WEIGHTS);
	});

	it("counts a question whose answer says nothing at all, at halfway", () => {
		const { parts } = scoreAnalysis(buildCvReports({ growth: { "too-few-roles": 1 } }));

		expect(parts).toEqual([{ id: "growth", weight: 7, value: 0.5 }]);
	});

	it("adds nothing for an option it does not know, as in a report from an older version", () => {
		const { parts } = scoreAnalysis(buildCvReports({ growth: { strong: 0.5, gone: 0.5 } }));

		expect(parts).toEqual([{ id: "growth", weight: 7, value: 0.5 }]);
	});

	it("never goes above 1, whatever the probabilities add up to", () => {
		const { parts, score } = scoreAnalysis(
			buildCvReports({ seniority: { senior: 0.7, lead: 0.7 } }),
		);

		expect(parts).toEqual([{ id: "seniority", weight: 10, value: 1 }]);
		expect(score).toBe(100);
	});

	it("never reads the photo, career gaps or anything it was not given a weight for", () => {
		const photo = { professional: 1 };
		const linkedin: LinkedinReport = { ...NO_LINKEDIN, skipped: null, answers: { photo } };

		expect(scoreAnalysis({ ...NOTHING, linkedin }).parts).toEqual([]);
		expect(scoreAnalysis(buildCvReports({ gap: { "over-2-years": 1 } })).parts).toEqual([]);
	});

	it.each([
		{ level: "principal", value: 1 },
		{ level: "senior", value: 1 },
		{ level: "mid", value: 0.5 },
		{ level: "junior", value: 0 },
		{ level: "intern", value: 0 },
	])("takes $level work as worth $value for a senior job", ({ level, value }) => {
		const { parts } = scoreAnalysis(buildCvReports({ seniority: { [level]: 1 } }));

		expect(parts).toEqual([{ id: "seniority", weight: 10, value }]);
	});

	it("reads LinkedIn's answers", () => {
		const linkedin: LinkedinReport = {
			...NO_LINKEDIN,
			skipped: null,
			answers: { "timeline-match": { "minor-differences": 1 } },
		};

		expect(scoreAnalysis({ ...NOTHING, linkedin }).score).toBeCloseTo(70);
	});

	it("pools a question across every repository read closely", () => {
		const github: GithubReport = {
			...NO_GITHUB,
			skipped: null,
			repositories: [
				buildRepository({ testing: { none: 1 } }),
				buildRepository({ testing: { thorough: 0.5, partial: 0.5 } }),
			],
		};

		expect(scoreAnalysis({ ...NOTHING, github }).parts).toEqual([
			{ id: "testing", weight: 6, value: expect.closeTo(0.4) },
		]);
	});

	it("does not count a repository that was not asked the question", () => {
		const github: GithubReport = {
			...NO_GITHUB,
			skipped: null,
			repositories: [buildRepository({ "error-handling": { deliberate: 1 } }), buildRepository({})],
		};

		expect(scoreAnalysis({ ...NOTHING, github }).parts).toEqual([
			{ id: "error-handling", weight: 5, value: 1 },
		]);
	});

	it("gives the same score whatever order the reports' answers came in", () => {
		const one = { "experience-relevance": { "same-role": 1 }, growth: { flat: 1 } };
		const other = { growth: { flat: 1 }, "experience-relevance": { "same-role": 1 } };

		expect(scoreAnalysis(buildCvReports(one))).toEqual(scoreAnalysis(buildCvReports(other)));
	});

	it("scores a whole candidate, with every question answered, at full confidence", () => {
		const full = { deliberate: 1 };
		const github: GithubReport = {
			...NO_GITHUB,
			skipped: null,
			repositories: [
				buildRepository({
					complexity: { infrastructure: 1 },
					commits: { logical: 1 },
					docs: { thorough: 1 },
					structure: full,
					testing: { thorough: 1 },
					"error-handling": full,
					security: full,
				}),
			],
		};
		const linkedin: LinkedinReport = {
			...NO_LINKEDIN,
			skipped: null,
			answers: {
				"timeline-match": { consistent: 1 },
				"titles-match": { consistent: 1 },
				activity: { expert: 1 },
			},
		};
		const cv: CvReport = {
			skipped: null,
			prompt: null,
			answers: {
				"experience-relevance": { "same-role": 1 },
				experience: { work: 1 },
				accomplishments: { "measured-outcomes": 1 },
				growth: { strong: 1 },
				seniority: { lead: 1 },
			},
		};

		expect(scoreAnalysis({ cv, linkedin, github, seniority: "senior" })).toMatchObject({
			score: 100,
			confidence: 1,
		});
	});
});
