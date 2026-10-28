import { MAX_REPOSITORY_MB } from "@xhire/db/schemas";
import { afterEach, describe, expect, it, vi } from "vitest";

import { checkRepository } from "@/server/repository";

/** The repository the candidate submits. */
const REPOSITORY = "https://github.com/galal/rate-limiter";

/** A public repository's size, in KB as GitHub counts it: 1.7 MB. */
const SMALL_KB = 1700;

/**
 * GitHub answers the next request with `body`, at `status`, with `headers`; the mock, to read
 * what was asked.
 */
function github(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
	const fetch = vi.fn(async () => Response.json(body, { status, headers }));
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("checkRepository", () => {
	it("accepts a public repository within the size, read from GitHub's API", async () => {
		const fetch = github(200, { private: false, size: SMALL_KB, name: "rate-limiter" });

		expect(await checkRepository(REPOSITORY)).toBeNull();
		expect(fetch).toHaveBeenCalledWith(
			"https://api.github.com/repos/galal/rate-limiter",
			expect.anything(),
		);
	});

	it("refuses an address that is no repository's, asking GitHub nothing", async () => {
		const fetch = github(200);

		expect(await checkRepository("github.com/galal/rate-limiter")).toBe("invalid");
		expect(await checkRepository("https://github.com/galal")).toBe("invalid");
		expect(fetch).not.toHaveBeenCalled();
	});

	it("refuses a repository GitHub does not show, blocks, or shows as private", async () => {
		for (const status of [403, 404]) {
			github(status);
			expect(await checkRepository(REPOSITORY)).toBe("notFound");
		}

		github(200, { private: true, size: SMALL_KB });
		expect(await checkRepository(REPOSITORY)).toBe("notFound");
	});

	it("refuses a repository larger than the most accepted", async () => {
		github(200, { private: false, size: MAX_REPOSITORY_MB * 1024 + 1 });

		expect(await checkRepository(REPOSITORY)).toBe("tooLarge");
	});

	it("asks for a retry while GitHub limits our requests", async () => {
		github(403, {}, { "x-ratelimit-remaining": "0" });
		expect(await checkRepository(REPOSITORY)).toBe("limited");

		github(429);
		expect(await checkRepository(REPOSITORY)).toBe("limited");
	});

	it("fails on any other answer", async () => {
		github(500);

		await expect(checkRepository(REPOSITORY)).rejects.toThrow("GitHub answered 500");
	});
});
