import { localBucket } from "@test/bucket";
import { bundled, cleanUp, type TestCommit } from "@test/git";
import { readTarball } from "@test/tar";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { withBundle } from "@/activities/assessment/repository";

/** The local bucket the archive is read from. */
const { put, stubEnv } = await localBucket("xhire");

beforeAll(stubEnv);

afterEach(cleanUp);

afterAll(() => {
	vi.unstubAllEnvs();
});

/** Where the test's bundle is archived. */
const KEY = "applications/0b6f/assessment/repo.bundle";

/** The files of a repository of these commits, packed then read back, leaving out these paths. */
async function packCommits(commits: readonly TestCommit[], left: readonly string[] = []) {
	put(KEY, await bundled(commits));
	const bytes = await withBundle({ key: KEY }, (repository) => repository.packHead(left));
	if (bytes === null) throw new Error("the bundle should be there");
	return readTarball(bytes);
}

describe("packHead", () => {
	it("holds every file on the default branch, lock files, images and secrets too", async () => {
		const files = {
			"README.md": "# Limiter",
			"pnpm-lock.yaml": "lockfileVersion: 9",
			"assets/logo.svg": "<svg />",
			".env": "SECRET=1",
		};

		expect(await packCommits([{ message: "feat: limit requests", files }])).toEqual(files);
	});

	it("holds the last commit's files, not an earlier one's", async () => {
		const commits = [
			{ message: "feat: first", files: { "a.ts": "first" } },
			{ message: "feat: second", files: { "a.ts": "second" } },
		];

		expect(await packCommits(commits)).toEqual({ "a.ts": "second" });
	});

	it("ignores what the repository's .gitattributes asks of an archive", async () => {
		const files = {
			".gitattributes": "tests/ export-ignore\nversion.txt export-subst\n",
			"tests/a.test.ts": "kept",
			"version.txt": "$Format:%H$",
		};

		expect(await packCommits([{ message: "feat: attributes", files }])).toEqual(files);
	});

	it("leaves out the paths asked, each read literally", async () => {
		const files = { "README.md": "# Limiter", "model[1].bin": "large", "model1.bin": "kept" };

		const read = await packCommits([{ message: "feat: model", files }], ["model[1].bin"]);

		expect(read).toEqual({ "README.md": "# Limiter", "model1.bin": "kept" });
	});
});
