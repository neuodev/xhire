import { afterEach, describe, expect, it, vi } from "vitest";

import {
	buildPageUrl,
	buildRawUrl,
	listFiles,
	readFile,
	readHttpError,
	readRepository,
} from "@/github";

/** The branch the file tests read: doocs/leetcode@main. */
const doocs = { owner: "doocs", repo: "leetcode", branch: "main" };

/** A folder and a file in it, both with a space and a `#`, as GitHub lists them. */
const FOLDER = "solution/0200-0299/0252.Meeting Rooms #1";
const README = `${FOLDER}/README_EN.md`;

/** An entry of a tree as GitHub lists it, with `changes`. */
function buildEntry(changes: Record<string, unknown>) {
	return {
		mode: "100644",
		type: "blob",
		sha: "abc",
		size: 1,
		url: "https://api.github.com",
		...changes,
	};
}

/** Answers the next request with this status and text, and returns the mock to inspect it. */
function answerText(status: number, text = "") {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(text, { status }));
}

/** Answers the next request with this tree, cut short by GitHub when `truncated`. */
function answerTree({ entries, truncated = false }: { entries: unknown[]; truncated?: boolean }) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(
			Response.json({ sha: "abc", url: "https://api.github.com", tree: entries, truncated }),
		);
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("listFiles", () => {
	it("lists the branch's files, recursively, leaving folders and submodules out", async () => {
		const fetchMock = answerTree({
			entries: [
				buildEntry({ path: FOLDER, mode: "040000", type: "tree", size: undefined }),
				buildEntry({ path: README }),
				buildEntry({
					path: "vendor",
					mode: "160000",
					type: "commit",
					size: undefined,
					url: undefined,
				}),
			],
		});

		expect(await listFiles(doocs)).toEqual([README]);
		expect(fetchMock.mock.calls.at(0)?.at(0)).toBe(
			"https://api.github.com/repos/doocs/leetcode/git/trees/main?recursive=true",
		);
	});

	it("throws when the branch has too many files for one listing", async () => {
		answerTree({ entries: [buildEntry({ path: README })], truncated: true });

		await expect(listFiles(doocs)).rejects.toThrow("too many files");
	});

	it("throws GitHub's status on an HTTP error", async () => {
		answerText(403, "API rate limit exceeded");

		await expect(listFiles(doocs)).rejects.toMatchObject({ status: 403 });
	});
});

describe("readFile", () => {
	it("reads the file's raw text, its path escaped", async () => {
		const fetchMock = answerText(200, "# Meeting Rooms");

		expect(await readFile({ ...doocs, path: README })).toBe("# Meeting Rooms");
		expect(fetchMock.mock.calls.at(0)?.at(0)).toBe(
			"https://raw.githubusercontent.com/doocs/leetcode/main/solution/0200-0299/0252.Meeting%20Rooms%20%231/README_EN.md",
		);
	});

	it("throws when the file is not there", async () => {
		answerText(404, "404: Not Found");

		await expect(readFile({ ...doocs, path: "missing.md" })).rejects.toThrow("HTTP 404");
	});
});

/** The repository a candidate submits, read with our token. */
const rateLimiter = { owner: "galal", repo: "rate-limiter", token: "github-token" };

/** A public repository's size, in KB as GitHub counts it: 1.7 MB. */
const SMALL_KB = 1700;

/** GitHub answers the next request with `body` as JSON, at `status`, with `headers`. */
function answerJson(status: number, body: unknown = {}, headers: Record<string, string> = {}) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValueOnce(Response.json(body, { status, headers }));
}

describe("readRepository", () => {
	it("reads a repository's privacy and size, with our token", async () => {
		const fetchMock = answerJson(200, { private: false, size: SMALL_KB, name: "rate-limiter" });

		expect(await readRepository(rateLimiter)).toEqual({
			kind: "found",
			private: false,
			size: SMALL_KB,
		});
		const [url, init] = fetchMock.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.github.com/repos/galal/rate-limiter");
		expect(new Headers(init?.headers).get("authorization")).toContain("github-token");
	});

	it("answers missing for a repository GitHub does not show, or blocks", async () => {
		answerJson(404, { message: "Not Found" });
		expect(await readRepository(rateLimiter)).toEqual({ kind: "missing" });

		answerJson(403, { message: "Repository access blocked" }, { "x-ratelimit-remaining": "4999" });
		expect(await readRepository(rateLimiter)).toEqual({ kind: "missing" });
	});

	it("answers limited over GitHub's rate limit: with Retry-After, no request left, or saying so", async () => {
		answerJson(429, {}, { "retry-after": "60" });
		expect(await readRepository(rateLimiter)).toEqual({ kind: "limited" });

		answerJson(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0" });
		expect(await readRepository(rateLimiter)).toEqual({ kind: "limited" });

		answerJson(403, { message: "You have exceeded a secondary rate limit" });
		expect(await readRepository(rateLimiter)).toEqual({ kind: "limited" });
	});

	it("throws any other answer, and a request that got none", async () => {
		answerJson(500, { message: "Server Error" });
		await expect(readRepository(rateLimiter)).rejects.toMatchObject({ status: 500 });

		vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
		await expect(readRepository(rateLimiter)).rejects.toThrow("aborted");
	});
});

describe("readHttpError", () => {
	it("is null for an error Octokit did not throw", () => {
		expect(readHttpError(new Error("not GitHub's"))).toBeNull();
	});
});

describe("buildRawUrl and buildPageUrl", () => {
	it("builds the raw and the page links of a file, each segment escaped", () => {
		expect(buildRawUrl({ ...doocs, path: "a b/c.png" })).toBe(
			"https://raw.githubusercontent.com/doocs/leetcode/main/a%20b/c.png",
		);
		expect(buildPageUrl({ ...doocs, path: FOLDER })).toBe(
			"https://github.com/doocs/leetcode/blob/main/solution/0200-0299/0252.Meeting%20Rooms%20%231",
		);
	});
});
