import type { CvReport, GithubReport, LinkedinReport } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { type AnalysisEvidence, scoreAnalysis } from "@/scoring/analysis";

/** A CV with nothing to report. */
const NO_CV: CvReport = { silence: "empty", answers: {}, prompt: null };

/** A LinkedIn with nothing to report. */
const NO_LINKEDIN: LinkedinReport = {
	silence: "no-linkedin",
	flags: [],
	recommendations: [],
	answers: {},
	prompt: null,
};

/** A GitHub with nothing to report. */
const NO_GITHUB: GithubReport = {
	silence: "no-github",
	activity: null,
	pick: null,
	repositories: [],
	openSource: null,
};

/** Nothing read of the candidate, for a senior job. */
const NOTHING: AnalysisEvidence = {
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
		facts: {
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

/** The evidence with these CV answers, and nothing else read. */
function buildCvEvidence(answers: CvReport["answers"]): AnalysisEvidence {
	return { ...NOTHING, cv: { silence: null, answers, prompt: null } };
}

describe("scoreAnalysis", () => {
	it("has no score, and no confidence, when nothing could be read of the candidate", () => {
		expect(scoreAnalysis(NOTHING)).toEqual({ score: null, confidence: 0, parts: [] });
	});

	it("is worth what the answer makes likely", () => {
		const { score, parts } = scoreAnalysis(
			buildCvEvidence({ "experience-relevance": { "same-role": 0.8, adjacent: 0.2 } }),
		);

		expect(parts).toEqual([
			{ id: "experience-relevance", weight: 20, value: expect.closeTo(0.94), evidence: 1 },
		]);
		expect(score).toBeCloseTo(94);
	});

	it("lowers the confidence, not the score, for what is missing", () => {
		const { score, confidence } = scoreAnalysis(
			buildCvEvidence({ "experience-relevance": { "same-role": 1 } }),
		);

		expect(score).toBe(100);
		expect(confidence).toBeCloseTo(20 / ALL_WEIGHTS);
	});

	it("weighs each question by its weight", () => {
		const { score } = scoreAnalysis(
			buildCvEvidence({
				"experience-relevance": { "same-role": 1 },
				accomplishments: { "titles-only": 1 },
			}),
		);

		expect(score).toBeCloseTo((100 * 20) / (20 + 8));
	});

	it("takes an option that says nothing as no evidence, never as a low value", () => {
		const { score, parts, confidence } = scoreAnalysis(
			buildCvEvidence({ growth: { "too-few-roles": 0.5, strong: 0.5 } }),
		);

		expect(parts).toEqual([{ id: "growth", weight: 7, value: 1, evidence: 0.5 }]);
		expect(score).toBe(100);
		expect(confidence).toBeCloseTo((7 * 0.5) / ALL_WEIGHTS);
	});

	it("skips a question whose answer says nothing at all", () => {
		expect(scoreAnalysis(buildCvEvidence({ growth: { "too-few-roles": 1 } }))).toEqual({
			score: null,
			confidence: 0,
			parts: [],
		});
	});

	it("ignores an option it does not know, as in a report from an older version", () => {
		const { parts } = scoreAnalysis(buildCvEvidence({ growth: { strong: 0.5, gone: 0.5 } }));

		expect(parts).toEqual([{ id: "growth", weight: 7, value: 1, evidence: 0.5 }]);
	});

	it("never reads the photo, career gaps or anything it was not given a weight for", () => {
		const photo = { professional: 1 };
		const linkedin: LinkedinReport = { ...NO_LINKEDIN, silence: null, answers: { photo } };

		expect(scoreAnalysis({ ...NOTHING, linkedin }).parts).toEqual([]);
		expect(scoreAnalysis(buildCvEvidence({ gap: { "over-2-years": 1 } })).parts).toEqual([]);
	});

	it.each([
		{ level: "principal", value: 1 },
		{ level: "senior", value: 1 },
		{ level: "mid", value: 0.5 },
		{ level: "junior", value: 0 },
		{ level: "intern", value: 0 },
	])("takes $level work as worth $value for a senior job", ({ level, value }) => {
		const { parts } = scoreAnalysis(buildCvEvidence({ seniority: { [level]: 1 } }));

		expect(parts).toEqual([{ id: "seniority", weight: 10, value, evidence: 1 }]);
	});

	it("reads LinkedIn's answers", () => {
		const linkedin: LinkedinReport = {
			...NO_LINKEDIN,
			silence: null,
			answers: { "timeline-match": { "minor-differences": 1 } },
		};

		expect(scoreAnalysis({ ...NOTHING, linkedin }).score).toBeCloseTo(70);
	});

	it("pools a question across every repository read closely", () => {
		const github: GithubReport = {
			...NO_GITHUB,
			silence: null,
			repositories: [
				buildRepository({ testing: { none: 1 } }),
				buildRepository({ testing: { thorough: 0.5, partial: 0.5 } }),
			],
		};

		expect(scoreAnalysis({ ...NOTHING, github }).parts).toEqual([
			{ id: "testing", weight: 6, value: expect.closeTo(0.4), evidence: 1 },
		]);
	});

	it("does not count a repository that was not asked the question", () => {
		const github: GithubReport = {
			...NO_GITHUB,
			silence: null,
			repositories: [buildRepository({ "error-handling": { deliberate: 1 } }), buildRepository({})],
		};

		expect(scoreAnalysis({ ...NOTHING, github }).parts).toEqual([
			{ id: "error-handling", weight: 5, value: 1, evidence: 1 },
		]);
	});

	it("gives the same score whatever order the reports' answers came in", () => {
		const one = { "experience-relevance": { "same-role": 1 }, growth: { flat: 1 } };
		const other = { growth: { flat: 1 }, "experience-relevance": { "same-role": 1 } };

		expect(scoreAnalysis(buildCvEvidence(one))).toEqual(scoreAnalysis(buildCvEvidence(other)));
	});

	it("scores a whole candidate, with every question answered, at full confidence", () => {
		const full = { deliberate: 1 };
		const github: GithubReport = {
			...NO_GITHUB,
			silence: null,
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
			silence: null,
			answers: {
				"timeline-match": { consistent: 1 },
				"titles-match": { consistent: 1 },
				activity: { expert: 1 },
			},
		};
		const cv: CvReport = {
			silence: null,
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
