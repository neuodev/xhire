import { describe, expect, it } from "vitest";
import {
	GITHUB_USERNAME,
	httpsUrl,
	LINKEDIN_USERNAME,
	PHONE,
	toGithubUsername,
	toLinkedinUsername,
	toPhone,
	toUrl,
} from "@/schemas/candidates";

describe("toPhone", () => {
	it("writes a number as people type it in E.164", () => {
		expect(toPhone("+20 100 123 4567")).toBe("+201001234567");
		expect(toPhone("00971-50-123-4567")).toBe("+971501234567");
		expect(toPhone("010 0123 4567")).toBe("+201001234567");
		expect(toPhone("(+966) 50.123.4567")).toBe("+966501234567");
	});

	it("leaves what it cannot read for the format check to reject", () => {
		expect(PHONE.test(toPhone("0100"))).toBe(false);
		expect(PHONE.test(toPhone("+20 100 123 4567"))).toBe(true);
	});
});

describe("toUrl", () => {
	it("adds https to a link pasted without it", () => {
		expect(toUrl(" behance.net/sara ")).toBe("https://behance.net/sara");
		expect(toUrl("https://sara.dev")).toBe("https://sara.dev");
		expect(toUrl("http://sara.dev")).toBe("http://sara.dev");
		expect(toUrl("  ")).toBe("");
	});

	it("keeps a link with a mistyped scheme as typed, for the URL check to reject", () => {
		expect(toUrl("htttps://ahmedghait.com")).toBe("htttps://ahmedghait.com");
		expect(httpsUrl().safeParse(toUrl("htttps://ahmedghait.com")).success).toBe(false);
	});
});

describe("httpsUrl", () => {
	it("takes an https URL on a real domain only", () => {
		expect(httpsUrl().safeParse("https://behance.net/sara").success).toBe(true);
		expect(httpsUrl().safeParse("https://sara.dev").success).toBe(true);
		expect(httpsUrl().safeParse("http://sara.dev").success).toBe(false);
		// What prefixing a typo used to make: the typo as the host.
		expect(httpsUrl().safeParse("https://htttps://ahmedghait.com").success).toBe(false);
		expect(httpsUrl().safeParse(toUrl("https:/ahmedghait.com")).success).toBe(false);
	});
});

describe("toGithubUsername", () => {
	it("reads the username from a name, @name or profile URL", () => {
		expect(toGithubUsername("octocat")).toBe("octocat");
		expect(toGithubUsername("@octocat")).toBe("octocat");
		expect(toGithubUsername("https://github.com/octocat/")).toBe("octocat");
		expect(toGithubUsername("www.github.com/octocat?tab=repositories")).toBe("octocat");
	});

	it("matches GitHub's rule for usernames", () => {
		expect(GITHUB_USERNAME.test("sara-ali")).toBe(true);
		expect(GITHUB_USERNAME.test("-sara")).toBe(false);
		expect(GITHUB_USERNAME.test("sara--ali")).toBe(false);
	});
});

describe("toLinkedinUsername", () => {
	it("reads the username from a name or profile URL", () => {
		expect(toLinkedinUsername("sara-ali")).toBe("sara-ali");
		expect(toLinkedinUsername("https://www.linkedin.com/in/sara-ali/")).toBe("sara-ali");
		expect(toLinkedinUsername("eg.linkedin.com/in/sara-ali?originalSubdomain=eg")).toBe("sara-ali");
	});

	it("decodes a name in Arabic, and keeps one it cannot decode", () => {
		const encoded = encodeURIComponent("سارة-علي");
		expect(toLinkedinUsername(`linkedin.com/in/${encoded}`)).toBe("سارة-علي");
		expect(toLinkedinUsername("sara%ali")).toBe("sara%ali");
	});

	it("matches LinkedIn's rule for custom URLs", () => {
		expect(LINKEDIN_USERNAME.test("sara-ali-123")).toBe(true);
		expect(LINKEDIN_USERNAME.test("سارة-علي")).toBe(true);
		expect(LINKEDIN_USERNAME.test("sa")).toBe(false);
		expect(LINKEDIN_USERNAME.test("sara ali")).toBe(false);
	});
});
