import { afterEach, describe, expect, it, vi } from "vitest";

import { file, files, pageUrl, rawUrl } from "@/github";

const doocs = { owner: "doocs", repo: "leetcode", branch: "main" };

/** A folder and a file in it, both with a space and a `#`, as GitHub lists them. */
const FOLDER = "solution/0200-0299/0252.Meeting Rooms #1";
const README = `${FOLDER}/README_EN.md`;

/** An entry of a tree as GitHub lists it, with `changes`. */
function entry(changes: Record<string, unknown>) {
	return {
		mode: "100644",
		type: "blob",
		sha: "abc",
		size: 1,
		url: "https://api.github.com",
		...changes,
	};
}

/** Answers the next request, and returns the mock to inspect it. */
function respond(status: number, text = "") {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(text, { status }));
}

/** Answers the next request with this tree, cut short by GitHub when `truncated`. */
function tree({ entries, truncated = false }: { entries: unknown[]; truncated?: boolean }) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(
			Response.json({ sha: "abc", url: "https://api.github.com", tree: entries, truncated }),
		);
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("files", () => {
	it("lists the branch's files, recursively, leaving folders and submodules out", async () => {
		const fetch = tree({
			entries: [
				entry({ path: FOLDER, mode: "040000", type: "tree", size: undefined }),
				entry({ path: README }),
				entry({ path: "vendor", mode: "160000", type: "commit", size: undefined, url: undefined }),
			],
		});

		expect(await files(doocs)).toEqual([README]);
		expect(fetch.mock.calls.at(0)?.at(0)).toBe(
			"https://api.github.com/repos/doocs/leetcode/git/trees/main?recursive=true",
		);
	});

	it("throws when the branch has too many files for one listing", async () => {
		tree({ entries: [entry({ path: README })], truncated: true });

		await expect(files(doocs)).rejects.toThrow("too many files");
	});

	it("throws GitHub's status when it refuses", async () => {
		respond(403, "API rate limit exceeded");

		await expect(files(doocs)).rejects.toMatchObject({ status: 403 });
	});
});

describe("file", () => {
	it("reads the file's raw text, its path escaped", async () => {
		const fetch = respond(200, "# Meeting Rooms");

		expect(await file({ ...doocs, path: README })).toBe("# Meeting Rooms");
		expect(fetch.mock.calls.at(0)?.at(0)).toBe(
			"https://raw.githubusercontent.com/doocs/leetcode/main/solution/0200-0299/0252.Meeting%20Rooms%20%231/README_EN.md",
		);
	});

	it("throws when the file is not there", async () => {
		respond(404, "404: Not Found");

		await expect(file({ ...doocs, path: "missing.md" })).rejects.toThrow("HTTP 404");
	});
});

describe("links", () => {
	it("builds the raw and the page links of a file, each segment escaped", () => {
		expect(rawUrl({ ...doocs, path: "a b/c.png" })).toBe(
			"https://raw.githubusercontent.com/doocs/leetcode/main/a%20b/c.png",
		);
		expect(pageUrl({ ...doocs, path: FOLDER })).toBe(
			"https://github.com/doocs/leetcode/blob/main/solution/0200-0299/0252.Meeting%20Rooms%20%231",
		);
	});
});
