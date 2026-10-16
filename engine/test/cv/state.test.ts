import { brief } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { MAX_CV_CHARACTERS } from "@/cv/criteria";
import type { CvDocument } from "@/cv/document";
import { state } from "@/cv/state";

/** 16 October 2026, 09:30 UTC. */
const NOW = Date.UTC(2026, 9, 16, 9, 30);

/** A CV read from its PDF, with this text. */
function document(text: string): CvDocument {
	return {
		text,
		pages: 1,
		bytes: 81_552,
		info: {
			title: null,
			author: null,
			creator: null,
			producer: null,
			createdAt: null,
			modifiedAt: null,
		},
	};
}

describe("state", () => {
	it("reads the job, then today's date and the CV's text", () => {
		const text = state({ brief, document: document("Sara Ahmed\nBackend Engineer"), now: NOW });

		const job = text.indexOf("# Job");
		const cv = text.indexOf("# Candidate's CV");
		expect(job).toBeGreaterThanOrEqual(0);
		expect(cv).toBeGreaterThan(job);
		expect(text).toContain(`Role: ${brief.role}`);
		expect(text).toContain("Today's date: 2026-10-16");
		expect(text.endsWith("Sara Ahmed\nBackend Engineer")).toBe(true);
	});

	it("cuts the CV at MAX_CV_CHARACTERS", () => {
		const text = state({
			brief,
			document: document("x".repeat(MAX_CV_CHARACTERS + 1)),
			now: NOW,
		});

		expect(text).toContain(`${"x".repeat(MAX_CV_CHARACTERS - 1)}…`);
		expect(text).not.toContain("x".repeat(MAX_CV_CHARACTERS));
	});
});
