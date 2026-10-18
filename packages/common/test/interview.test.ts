import { describe, expect, it } from "vitest";

import { INTERVIEW_END_REASONS, INTERVIEW_KINDS } from "@/interview";

/** Enum values are lower kebab-case everywhere (AGENTS.md). */
const KEBAB = /^[a-z]+(-[a-z]+)*$/u;

describe("interviews", () => {
	it("names its kinds and end reasons in lower kebab-case", () => {
		for (const value of [...INTERVIEW_KINDS, ...INTERVIEW_END_REASONS])
			expect(value).toMatch(KEBAB);
	});
});
