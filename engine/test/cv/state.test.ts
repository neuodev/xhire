import { document } from "@test/cv/fixtures";
import { brief } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { MAX_CV_CHARACTERS } from "@/cv/criteria";
import { renderCvState } from "@/cv/state";

/** 16 October 2026, 09:30 UTC. */
const NOW = Date.UTC(2026, 9, 16, 9, 30);

describe("renderCvState", () => {
	it("reads the job, then today's date and the CV's text", () => {
		const text = renderCvState({
			brief,
			document: document("Sara Ahmed\nBackend Engineer"),
			now: NOW,
		});

		const job = text.indexOf("# Job");
		const cv = text.indexOf("# Candidate's CV");
		expect(job).toBeGreaterThanOrEqual(0);
		expect(cv).toBeGreaterThan(job);
		expect(text).toContain(`Role: ${brief.role}`);
		expect(text).toContain("Today's date: 2026-10-16");
		expect(text.endsWith("Sara Ahmed\nBackend Engineer")).toBe(true);
	});

	it("cuts the CV at MAX_CV_CHARACTERS", () => {
		const text = renderCvState({
			brief,
			document: document("x".repeat(MAX_CV_CHARACTERS + 1)),
			now: NOW,
		});

		expect(text).toContain(`${"x".repeat(MAX_CV_CHARACTERS - 1)}…`);
		expect(text).not.toContain("x".repeat(MAX_CV_CHARACTERS));
	});
});
