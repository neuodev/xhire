import { describe, expect, it } from "vitest";

import { revision, summaryMessage } from "@/summary/shared";

describe("summaryMessage", () => {
	it("puts what the analysis read between the tags, then lists what it found", () => {
		expect(
			summaryMessage({ text: "# Job", findings: ["seniority: senior (80%)", "gap: none (100%)"] }),
		).toBe(`# What the analysis read

<sources>
# Job
</sources>

# What the analysis found

- seniority: senior (80%)
- gap: none (100%)`);
	});

	it("says when the analysis found nothing", () => {
		expect(summaryMessage({ text: "# Job", findings: [] })).toContain("(nothing found)");
	});
});

describe("revision", () => {
	it("lists the rules the last summary broke, and why", () => {
		const failed = [{ key: "agrees", rationale: "It calls him mid; the analysis, senior." }];

		expect(revision.render({ failed })).toContain(
			"# Your last summary broke these rules\n\n- agrees: It calls him mid; the analysis, senior.",
		);
	});
});
