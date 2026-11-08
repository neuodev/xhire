import { newApplicationId } from "@xhire/common";
import type { Analysis } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { readFindings } from "@/applications/analysis";

/** A LinkedIn read, finding no photo. */
const LINKEDIN: Analysis = {
	applicationId: newApplicationId(),
	version: 1,
	createdAt: 1_000,
	source: "linkedin",
	report: {
		skipped: null,
		flags: [{ flag: "no-photo", details: {} }],
		recommendations: [],
		answers: {},
		prompt: null,
	},
};

describe("readFindings", () => {
	it("gives each source its analysis, summary and flags", () => {
		const findings = readFindings({
			analyses: [LINKEDIN],
			score: { flags: ["empty-github"] },
			summaries: [{ subject: "linkedin", text: "Employers agree." }],
		});
		expect(findings.linkedin.found).toEqual(LINKEDIN);
		expect(findings.linkedin.summary).toBe("Employers agree.");
		expect(findings.linkedin.flags.map((flag) => flag.kind)).toEqual(["no-photo"]);
		expect(findings.github.flags.map((flag) => flag.kind)).toEqual(["empty-github"]);
	});

	it("has nothing of a source not read", () => {
		const findings = readFindings({ analyses: [], score: null, summaries: [] });
		expect(findings.cv).toEqual({ found: null, summary: null });
	});
});
