import { newCuratedAssessment } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { CuratedAssessmentSchema } from "@/schemas/assessments";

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
		["a field the format lacks", { slug: "prepaid-wallet-metering-api" }],
	])("refuses %s", (_, overrides) => {
		expect(CuratedAssessmentSchema.safeParse(file(overrides)).success).toBe(false);
	});
});
