import { prompt } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { buildJobValues, cut, jobSection } from "@/screening/job";

describe("cut", () => {
	it("keeps a short text, and cuts a long one with an ellipsis", () => {
		expect(cut("abc", 4)).toBe("abc");
		expect(cut("abcdef", 4)).toBe("abc…");
	});
});

describe("jobSection", () => {
	it("reads the job, saying what the recruiter left out", () => {
		const text = prompt(jobSection).render(
			buildJobValues({ role: "Backend Engineer", seniority: null, skills: [], description: null }),
		);

		expect(text).toContain("Role: Backend Engineer");
		expect(text).toContain("Seniority: (not given)");
		expect(text).toContain("Skills: (none)");
		expect(text).toContain("(no description)");
	});
});
