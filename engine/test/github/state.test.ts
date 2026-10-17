import { repository } from "@test/github/fixtures";
import { brief } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { pickState } from "@/github/state";

describe("pickState", () => {
	it("reads the job, then every repository, numbered, with the opening of its README", () => {
		const text = pickState({
			brief,
			repositories: [
				repository({ name: "dotfiles", readme: null, description: null, topics: [] }),
				repository({ homepage: "https://ledger.example.com" }),
			],
		});

		const job = text.indexOf("# Job");
		const repositories = text.indexOf("# Candidate's GitHub repositories");
		expect(job).toBeGreaterThanOrEqual(0);
		expect(repositories).toBeGreaterThan(job);
		expect(text).toContain(`Role: ${brief.role}`);
		expect(text).toContain(
			[
				"## Repository 1: dotfiles",
				"",
				"Description: (none)",
				"Languages: TypeScript, CSS",
				"Topics: (none)",
				"Homepage: (none)",
				"Stars: 12, forks: 3",
				"Created 2025-01-10, last pushed 2026-10-01",
				"Archived: no",
				"Template: no",
				"",
				"README, its opening:",
				"(none)",
			].join("\n"),
		);
		expect(text).toContain("## Repository 2: ledger");
		expect(text).toContain("Homepage: https://ledger.example.com");
		expect(text.endsWith("# Ledger\n\nBookkeeping for small shops, with a REST API.")).toBe(true);
	});

	it("says when a repository is archived or a template", () => {
		const text = pickState({
			brief,
			repositories: [repository({ archived: true, template: true })],
		});

		expect(text).toContain(
			"Archived: yes, read-only and no longer worked on\nTemplate: yes, others generate repositories from it",
		);
	});

	it("says when there is no repository", () => {
		expect(pickState({ brief, repositories: [] })).toContain(
			"forks left out, the latest pushed first.\n\n(none)",
		);
	});
});
