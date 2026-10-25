import { describe, expect, it } from "vitest";

import { questionFile } from "@/schemas/questions";

describe("questionFile", () => {
	it("keeps each question's files in its folder, by source and its id there", () => {
		expect(questionFile("leetcode", "two-sum", "e16f2192.png")).toBe(
			"questions/leetcode/two-sum/e16f2192.png",
		);
	});
});
