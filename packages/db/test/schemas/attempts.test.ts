import { describe, expect, it } from "vitest";

import { GITHUB_REPOSITORY } from "@/schemas/attempts";

describe("GITHUB_REPOSITORY", () => {
	it("takes a GitHub repository's address, capturing its owner and name", () => {
		expect(GITHUB_REPOSITORY.exec("https://github.com/galal/rate-limiter")?.slice(1)).toEqual([
			"galal",
			"rate-limiter",
		]);
		for (const url of [
			"https://github.com/galal",
			"https://github.com/galal/rate-limiter.git",
			"https://github.com/galal/rate-limiter/",
			"http://github.com/galal/rate-limiter",
			"github.com/galal/rate-limiter",
		])
			expect(GITHUB_REPOSITORY.test(url)).toBe(false);
	});
});
