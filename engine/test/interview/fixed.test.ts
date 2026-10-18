import { CallSectionSchema } from "@xhire/common";
import { describe, expect, it } from "vitest";

import {
	FIXED_MUST_MINUTES,
	FIXED_SECTIONS,
	FIXED_TOPICS,
	FIXED_TOPICS_TEXT,
} from "@/interview/fixed";

describe("FIXED_SECTIONS", () => {
	it("are culture fit's two questions and the three past situations, each a valid section", () => {
		expect(FIXED_SECTIONS.map(({ name, questions }) => [name, questions.length])).toEqual([
			["culture-fit", 2],
			["past-situations", 3],
		]);
		for (const section of FIXED_SECTIONS) expect(CallSectionSchema.parse(section)).toEqual(section);
	});

	it("name one topic a question, for Sonnet to leave to them", () => {
		const questions = FIXED_SECTIONS.flatMap(({ questions }) => questions);

		expect(FIXED_TOPICS).toHaveLength(questions.length);
		expect(FIXED_TOPICS_TEXT).toBe(FIXED_TOPICS.join("; "));
	});

	it("take 2 + 2 + 3 = 7 must minutes, the first past situation must, the others if time is left", () => {
		expect(FIXED_MUST_MINUTES).toBe(7);
		const situations = FIXED_SECTIONS.at(1)?.questions.map(({ priority }) => priority);
		expect(situations).toEqual(["must", "if-time", "if-time"]);
	});
});
