import { document } from "@test/cv/fixtures";
import { brief, NOW, profile, recommendation, role } from "@test/linkedin/fixtures";
import { describe, expect, it } from "vitest";

import { renderLinkedinState } from "@/linkedin/state";

describe("renderLinkedinState", () => {
	it("reads the job, then the profile, the CV, recommendations and activity", () => {
		const text = renderLinkedinState({
			brief,
			cv: document("Sara Ahmed\nSenior Backend Engineer at Paymob, 2022 to present"),
			linkedin: profile({
				positions: [
					role("Paymob", "2022-01", "present", { title: "Senior Backend Engineer" }),
					role("Acme", "2018-01", "2019-06", {
						title: null,
						company: null,
						type: null,
						description: null,
					}),
				],
			}),
			recommended: [recommendation("Mona")],
			posts: [{ text: "How we shard Postgres", postedAt: NOW }],
			comments: [
				{ text: "Agreed, idempotency keys help.", postedAt: NOW, post: "Payments at scale" },
			],
		});

		expect(text).toContain("# Job");
		expect(text).toContain(
			"Role: Senior Backend Engineer\nSeniority: senior\nSkills: Go, PostgreSQL",
		);
		expect(text).toContain("- Senior Backend Engineer at Paymob (full-time), 2022-01 to present");
		expect(text).toContain("  Built the payments service.");
		expect(text).toContain("- (untitled role) at (unnamed company), 2018-01 to 2019-06");
		expect(text).toContain("- Cairo University, BSc, 2014-09 to 2018-06");
		const cv = text.indexOf("# Candidate's CV");
		expect(cv).toBeGreaterThan(text.indexOf("# Candidate's LinkedIn"));
		expect(cv).toBeLessThan(text.indexOf("# Recommendations"));
		expect(text).toContain("Sara Ahmed\nSenior Backend Engineer at Paymob, 2022 to present");
		expect(text).toContain("## Recommendation 1\n\nFrom: Mona, Engineering Manager");
		expect(text).toContain("- 2026-10-15: How we shard Postgres");
		expect(text).toContain('- 2026-10-15 on "Payments at scale": Agreed, idempotency keys help.');
	});

	it("says what the profile does not give, rather than leaving it blank", () => {
		const text = renderLinkedinState({
			brief: { role: null, description: null, seniority: null, skills: [] },
			cv: null,
			linkedin: profile({
				headline: null,
				about: null,
				positions: [],
				schools: [{ name: null, degree: null, start: null, end: null }],
				skills: [],
			}),
			recommended: [{ writer: null, headline: null, text: "Great." }],
			posts: [],
			comments: [{ text: "Nice", postedAt: NOW, post: null }],
		});

		expect(text).toContain("Role: (not given)\nSeniority: (not given)\nSkills: (none)");
		expect(text).toContain("(no description)");
		expect(text).toContain("Headline: (none)");
		expect(text).toContain("Experience:\n(none)");
		expect(text).toContain("- (unnamed school), ? to ?");
		expect(text).toMatch(/# Candidate's CV\n\n[^#]*\n\n\(none\)/);
		expect(text).toContain("From: (unnamed writer)");
		expect(text).toContain("Their posts:\n(none)");
		expect(text).toContain("- 2026-10-15: Nice");
	});
});
