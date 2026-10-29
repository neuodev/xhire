import { submission } from "@test/assessment/fixtures";
import { describe, expect, it } from "vitest";

import { stateOf } from "@/assessment/state";

describe("stateOf", () => {
	it("reads the whole submission, the rubric left to the questions", () => {
		const text = stateOf(submission());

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
