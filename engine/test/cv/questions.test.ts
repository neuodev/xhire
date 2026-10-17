import { SENIORITIES } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { ACCOMPLISHMENTS, EXPERIENCE, GAP, GROWTH, RELEVANCE, SENIORITY } from "@/cv/criteria";
import { cvQuestions, QUESTION } from "@/cv/questions";

describe("cvQuestions", () => {
	it("asks every question, each with its options as Clef reads them", () => {
		const asked = cvQuestions.render();

		expect(Object.keys(asked)).toEqual(Object.values(QUESTION));
		expect(asked[QUESTION.experience]?.criteria).toEqual(EXPERIENCE);
		expect(asked[QUESTION.relevance]?.criteria).toEqual(RELEVANCE);
		expect(asked[QUESTION.relevance]?.instructions).toContain("the job they applied to (# Job)?");
		expect(asked[QUESTION.accomplishments]?.criteria).toEqual(ACCOMPLISHMENTS);
		expect(asked[QUESTION.growth]?.criteria).toEqual(GROWTH);
		expect(asked[QUESTION.gap]?.criteria).toEqual(GAP);
		expect(asked[QUESTION.seniority]?.criteria).toEqual(SENIORITY);
	});

	it("offers the seniority levels a job is posted at, so the two compare", () => {
		expect(Object.keys(SENIORITY)).toEqual(SENIORITIES);
	});
});
