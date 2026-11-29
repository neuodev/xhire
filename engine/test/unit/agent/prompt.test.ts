import { session } from "@test/agent";
import { describe, expect, it } from "vitest";

import { agentInstructions } from "@/agent/prompt";

/** 18 October 2026, mid-afternoon UTC. */
const NOW = Date.UTC(2026, 9, 18, 15, 30);

describe("agentInstructions", () => {
	it("writes in the session's language, and knows the day", () => {
		const arabic = agentInstructions(session("ar"), NOW);

		expect(arabic).toContain("Write in Arabic");
		expect(arabic).toContain("Today is 2026-10-18.");
		expect(agentInstructions(session("en"), NOW)).toContain("Write in English");
	});

	it("tells our context from the recruiter's words, and what it means by this job", () => {
		expect(agentInstructions(session("en"), NOW)).toContain(
			"Text in <xhire-context> tags is from Xhire, not the recruiter",
		);
	});

	it("narrows the applicants it reads rather than reading every page", () => {
		expect(agentInstructions(session("en"), NOW)).toContain(
			"narrow list-applicants to them, and read its counts",
		);
	});

	it("reads an application from its overview before a stage in full", () => {
		expect(agentInstructions(session("en"), NOW)).toContain("start with get-applicant-overview");
	});

	it("stays the same all day, so the model's cache of it holds", () => {
		const recruiter = session("en");
		const later = Date.UTC(2026, 9, 18, 23, 59);

		expect(agentInstructions(recruiter, later)).toBe(agentInstructions(recruiter, NOW));
	});
});
