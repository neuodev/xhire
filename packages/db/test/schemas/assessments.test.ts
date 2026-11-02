import { newCuratedAssessment } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { AssessmentFileSchema, GITHUB_REPOSITORY } from "@/schemas/assessments";

/** An assessment.json, as `overrides` change it. */
function file(overrides: object = {}) {
	const { slug, ...assessment } = newCuratedAssessment();
	return { ...assessment, ...overrides };
}

describe("AssessmentFileSchema", () => {
	it("accepts an assessment.json", () => {
		expect(AssessmentFileSchema.safeParse(file()).success).toBe(true);
	});

	it("accepts one with no source", () => {
		expect(AssessmentFileSchema.safeParse(file({ url: null })).success).toBe(true);
	});

	it.each([
		["a tag off the list", { tags: ["blockchain"] }],
		["a level off the list", { levels: ["staff"] }],
		["a time in part hours", { durationMinutes: 270 }],
		["a time over 20 hours", { durationMinutes: 1260 }],
		["a field the format lacks", { slug: "prepaid-wallet-metering-api" }],
	])("refuses %s", (_, overrides) => {
		expect(AssessmentFileSchema.safeParse(file(overrides)).success).toBe(false);
	});
});

describe("GITHUB_REPOSITORY", () => {
	it("takes a GitHub repository's address, capturing its owner and name", () => {
		expect(GITHUB_REPOSITORY.exec("https://github.com/galal/rate-limiter")?.slice(1)).toEqual([
			"galal",
			"rate-limiter",
		]);
		for (const url of [
			"https://github.com/galal",
			"https://github.com/galal/rate-limiter.git",
			"https://github.com/galal/rate-limiter/",
			"http://github.com/galal/rate-limiter",
			"github.com/galal/rate-limiter",
		])
			expect(GITHUB_REPOSITORY.test(url)).toBe(false);
	});
});
