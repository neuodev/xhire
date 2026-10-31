import { submission } from "@test/assessment/fixtures";
import { describe, expect, it } from "vitest";

import { submissionState } from "@/assessment/state";

describe("submissionState", () => {
	it("reads the whole submission, the rubric left to the questions", () => {
		const text = submissionState(submission());

		const headings = text.split("\n").filter((line) => line.startsWith("# "));
		expect(headings).toEqual([
			"# Assessment",
			"# Tree",
			"# Files",
			"# Rate limiter",
			"# Commits",
			"# Pull requests",
			"# Issues",
		]);
		expect(text).toContain("Limit each client to 10 requests a second.");
		expect(text).toContain("2 files of their own");
		expect(text).toContain("; 0 more left out for room.");
		expect(text).toContain("2 commits on its default branch;");
		expect(text).toContain("1 pull requests, 1 merged;");
		expect(text).toContain("1 issues, 0 closed;");
		expect(text).toContain("## src/limiter.ts\n\n```\nexport const limit = 10;\n```");
		expect(text).toContain("- 2026-09-01, +20 −4 in 2 files: feat: refill per second");
		expect(text).toContain(
			"## Pull request 2: Add a sliding window\n\nclosed, merged, opened 2026-09-01\n\nRefills per second.",
		);
		expect(text).toContain(
			"## Issue 1: Limit per key\n\nopen, opened 2026-08-30\n\nEach API key gets its own bucket.",
		);
		expect(text).not.toContain("Returns 429");
	});
});
