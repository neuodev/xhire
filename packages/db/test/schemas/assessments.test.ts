import { newCuratedAssessment } from "@test/fixtures";
import { describe, expect, it } from "vitest";

import { AssessmentFileSchema } from "@/schemas/assessments";

/** An assessment.json, as `overrides` change it. */
function file(overrides: object = {}) {
	const { slug, ...assessment } = newCuratedAssessment();
	return { ...assessment, ...overrides };
}

describe("AssessmentFileSchema", () => {
	it("accepts an assessment.json", () => {
		expect(AssessmentFileSchema.safeParse(file()).success).toBe(true);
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
