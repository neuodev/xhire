import { MAX_REPOSITORY_MB } from "@xhire/db/schemas";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkRepository } from "@/server/repository";

/** The repository the candidate submits. */
const REPOSITORY = "https://github.com/galal/rate-limiter";

/** A public repository's size, in KB as GitHub counts it: 1.7 MB. */
const SMALL_KB = 1700;

/**
 * GitHub answers the next request with `body`, at `status`, with `headers`; the mock, to read
 * what was asked. Only GitHub is faked: our client (@xhire/api's github) runs as it is.
 */
function github(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) =>
		Response.json(body, { status, headers }),
	);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}

beforeEach(() => {
	vi.stubEnv("GITHUB_TOKEN", "github-token");
});

afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
});

describe("checkRepository", () => {
	it("accepts a public repository within the size, read from GitHub's API with our token", async () => {
		const fetch = github(200, { private: false, size: SMALL_KB, name: "rate-limiter" });

		expect(await checkRepository(REPOSITORY)).toBeNull();
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.github.com/repos/galal/rate-limiter");
		expect(new Headers(init?.headers).get("authorization")).toContain("github-token");
	});

	it("refuses an address that is no repository's, asking GitHub nothing", async () => {
		const fetch = github(200);

		expect(await checkRepository("github.com/galal/rate-limiter")).toBe("invalid");
		expect(await checkRepository("https://github.com/galal")).toBe("invalid");
		expect(fetch).not.toHaveBeenCalled();
	});

	it("refuses a repository GitHub does not show, or shows as private", async () => {
		github(404);
		expect(await checkRepository(REPOSITORY)).toBe("not-found");

		github(200, { private: true, size: SMALL_KB });
		expect(await checkRepository(REPOSITORY)).toBe("not-found");
	});

	it("refuses a repository larger than the most accepted", async () => {
		github(200, { private: false, size: MAX_REPOSITORY_MB * 1024 + 1 });

		expect(await checkRepository(REPOSITORY)).toBe("too-large");
	});

	it("asks for a retry while GitHub limits our requests", async () => {
		github(429, {}, { "retry-after": "60" });

		expect(await checkRepository(REPOSITORY)).toBe("limited");
	});

	it("fails on any other answer, and without our token", async () => {
		github(500);
		await expect(checkRepository(REPOSITORY)).rejects.toMatchObject({ status: 500 });

		vi.stubEnv("GITHUB_TOKEN", "");
		await expect(checkRepository(REPOSITORY)).rejects.toThrow();
	});
});
