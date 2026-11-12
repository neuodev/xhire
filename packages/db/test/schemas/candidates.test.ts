import { describe, expect, it } from "vitest";
import {
	buildHttpsUrlSchema,
	GITHUB_USERNAME,
	LINKEDIN_USERNAME,
	normalizeGithubUsername,
	normalizeLinkedinUsername,
	normalizePhone,
	normalizeUrl,
	PHONE,
} from "@/schemas/candidates";

describe("normalizePhone", () => {
	it("writes a number as people type it in E.164", () => {
		expect(normalizePhone("+20 100 123 4567")).toBe("+201001234567");
		expect(normalizePhone("00971-50-123-4567")).toBe("+971501234567");
		expect(normalizePhone("010 0123 4567")).toBe("+201001234567");
		expect(normalizePhone("(+966) 50.123.4567")).toBe("+966501234567");
	});

	it("leaves what it cannot read for the format check to reject", () => {
		expect(PHONE.test(normalizePhone("0100"))).toBe(false);
		expect(PHONE.test(normalizePhone("+20 100 123 4567"))).toBe(true);
	});
});

describe("normalizeUrl", () => {
	it("adds https to a link pasted without it", () => {
		expect(normalizeUrl(" behance.net/galal ")).toBe("https://behance.net/galal");
		expect(normalizeUrl("https://galal.dev")).toBe("https://galal.dev");
		expect(normalizeUrl("http://galal.dev")).toBe("http://galal.dev");
		expect(normalizeUrl("  ")).toBe("");
	});

	it("keeps a link with a mistyped scheme as typed, for the URL check to reject", () => {
		expect(normalizeUrl("htttps://ahmedghait.com")).toBe("htttps://ahmedghait.com");
		expect(buildHttpsUrlSchema().safeParse(normalizeUrl("htttps://ahmedghait.com")).success).toBe(
			false,
		);
	});
});

describe("buildHttpsUrlSchema", () => {
	it("takes an https URL on a real domain only", () => {
		expect(buildHttpsUrlSchema().safeParse("https://behance.net/galal").success).toBe(true);
		expect(buildHttpsUrlSchema().safeParse("https://galal.dev").success).toBe(true);
		expect(buildHttpsUrlSchema().safeParse("http://galal.dev").success).toBe(false);
		// What prefixing a typo used to make: the typo as the host.
		expect(buildHttpsUrlSchema().safeParse("https://htttps://ahmedghait.com").success).toBe(false);
		expect(buildHttpsUrlSchema().safeParse(normalizeUrl("https:/ahmedghait.com")).success).toBe(
			false,
		);
	});
});

describe("normalizeGithubUsername", () => {
	it("reads the username from a name, @name or profile URL", () => {
		expect(normalizeGithubUsername("octocat")).toBe("octocat");
		expect(normalizeGithubUsername("@octocat")).toBe("octocat");
		expect(normalizeGithubUsername("https://github.com/octocat/")).toBe("octocat");
		expect(normalizeGithubUsername("www.github.com/octocat?tab=repositories")).toBe("octocat");
	});

	it("matches GitHub's rule for usernames", () => {
		expect(GITHUB_USERNAME.test("galal-ali")).toBe(true);
		expect(GITHUB_USERNAME.test("-galal")).toBe(false);
		expect(GITHUB_USERNAME.test("galal--ali")).toBe(false);
	});
});

describe("normalizeLinkedinUsername", () => {
	it("reads the username from a name or profile URL", () => {
		expect(normalizeLinkedinUsername("galal-ali")).toBe("galal-ali");
		expect(normalizeLinkedinUsername("https://www.linkedin.com/in/galal-ali/")).toBe("galal-ali");
		expect(normalizeLinkedinUsername("eg.linkedin.com/in/galal-ali?originalSubdomain=eg")).toBe(
			"galal-ali",
		);
	});

	it("decodes a name in Arabic, and keeps one it cannot decode", () => {
		const encoded = encodeURIComponent("جلال-علي");
		expect(normalizeLinkedinUsername(`linkedin.com/in/${encoded}`)).toBe("جلال-علي");
		expect(normalizeLinkedinUsername("galal%ali")).toBe("galal%ali");
	});

	it("matches LinkedIn's rule for custom URLs", () => {
		expect(LINKEDIN_USERNAME.test("galal-ali-123")).toBe(true);
		expect(LINKEDIN_USERNAME.test("جلال-علي")).toBe(true);
		expect(LINKEDIN_USERNAME.test("sa")).toBe(false);
		expect(LINKEDIN_USERNAME.test("galal ali")).toBe(false);
	});
});
