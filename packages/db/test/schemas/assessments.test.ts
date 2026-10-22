import { newCuratedAssessment } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { CuratedAssessmentSchema, curatedFile } from "@/schemas/assessments";

/** An assessment.json, as `overrides` change it. */
function file(overrides: object = {}) {
	const { slug, ...assessment } = newCuratedAssessment();
	return { ...assessment, ...overrides };
}

describe("CuratedAssessmentSchema", () => {
	it("accepts an assessment.json", () => {
		expect(CuratedAssessmentSchema.safeParse(file()).success).toBe(true);
	});

	it.each([
		["a tag off the list", { tags: ["blockchain"] }],
		["a level off the list", { levels: ["staff"] }],
		["an absolute data file", { dataFiles: ["/etc/passwd"] }],
		["a data file outside its folder", { dataFiles: ["../x.csv"] }],
		["a data file with an empty segment", { dataFiles: ["data//x.csv"] }],
		["a field the format lacks", { slug: "prepaid-wallet-metering-api" }],
	])("refuses %s", (_, overrides) => {
		expect(CuratedAssessmentSchema.safeParse(file(overrides)).success).toBe(false);
	});
});

describe("curatedFile", () => {
	it("keeps each assessment's files in its own folder", () => {
		expect(curatedFile("recommender", "data/sales.csv")).toBe(
			"assessments/curated/recommender/data/sales.csv",
		);
	});
});
