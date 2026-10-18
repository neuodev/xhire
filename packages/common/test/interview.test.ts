import { describe, expect, it } from "vitest";

import {
	INTERVIEW_END_REASONS,
	INTERVIEW_KINDS,
	QUESTION_PRIORITIES,
	QUESTION_STATUSES,
} from "@/interview";

/** Enum values are lower kebab-case everywhere (AGENTS.md). */
const KEBAB = /^[a-z]+(-[a-z]+)*$/u;

describe("interviews", () => {
	it("names its kinds, end reasons, and questions' priorities and statuses in lower kebab-case", () => {
		const values = [
			...INTERVIEW_KINDS,
			...INTERVIEW_END_REASONS,
			...QUESTION_PRIORITIES,
			...QUESTION_STATUSES,
		];
		for (const value of values) expect(value).toMatch(KEBAB);
	});
});
