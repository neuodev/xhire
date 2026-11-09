import { describe, expect, it } from "vitest";

import { spentOn } from "@/analysis/analyzed";
import type { ModelRequest } from "@/shared/judge";

const request: ModelRequest = {
	model: "clef",
	mode: "direct",
	prompt: "prompts/0b6f/cv.txt",
	inputTokens: 4_526,
	outputTokens: 0,
	cacheWriteTokens: 0,
	cacheReadTokens: 0,
};

describe("spentOn", () => {
	it("tags the request a judgement made with what it was for", () => {
		expect(spentOn("cv", { request })).toEqual([{ ...request, task: "cv" }]);
	});

	it("spends nothing for a judgement that asked nothing", () => {
		expect(spentOn("linkedin", { request: null })).toEqual([]);
	});
});
