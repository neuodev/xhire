import { localBucket } from "@test/bucket";
import { bundled, cleanUp, FIRST_COMMIT, type TestCommit } from "@test/git";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { withBundle } from "@/activities/assessment/repository";
import { TITLE_CHARACTERS } from "@/assessment/criteria";
import type { CloneReader } from "@/assessment/repository";
import { COMMIT_BODY_CHARACTERS } from "@/github/criteria";

/** The local bucket the archive is read from. */
const { put, stubEnv } = await localBucket("xhire");

beforeAll(stubEnv);

afterEach(cleanUp);

afterAll(() => {
	vi.unstubAllEnvs();
});

/** Milliseconds in a second. */
const MS_PER_SECOND = 1000;

/** Where the test's bundle is archived. */
const KEY = "applications/0b6f/assessment/repo.bundle";

/** Runs `use` on a repository of these commits, archived under KEY. */
async function inBundle<T>(
	commits: readonly TestCommit[],
	use: (repository: CloneReader) => Promise<T>,
): Promise<T | null> {
	put(KEY, await bundled(commits));
	return withBundle({ key: KEY }, use);
}

describe("withBundle", () => {
	it("lists the tree, and reads only the files asked for, a binary one left out", async () => {
		const files = {
			"README.md": "# Limiter",
			"src/index.ts": "export const limit = 10;",
			"src/blob.ts": new Uint8Array([104, 0, 105]),
		};
		const commits = [{ message: "feat: limit requests", files }];

		const read = await inBundle(commits, async (repository) => {
			const tree = await repository.tree();
			const asked = tree.filter(({ path }) => path !== "src/index.ts");
			return { tree, texts: await repository.texts(asked) };
		});

		expect(read?.tree.map(({ path, bytes }) => ({ path, bytes }))).toEqual([
			{ path: "README.md", bytes: 9 },
			{ path: "src/blob.ts", bytes: 3 },
			{ path: "src/index.ts", bytes: 24 },
		]);
		expect(read?.texts).toEqual([{ path: "README.md", text: "# Limiter", bytes: 9 }]);
	});

	it("reads the same content under two paths, each as its own file", async () => {
		const files = { "a.ts": "export {};", "b.ts": "export {};" };

		const texts = await inBundle([{ message: "feat: start", files }], async (repository) =>
			repository.texts(await repository.tree()),
		);

		expect(texts?.map(({ path }) => path)).toEqual(["a.ts", "b.ts"]);
	});

	it("logs the commits, newest first, with what each changed, their headlines and bodies cut", async () => {
		const headline = `fix: ${"h".repeat(TITLE_CHARACTERS)}`;
		const body = "y".repeat(COMMIT_BODY_CHARACTERS + 1);

		const history = await inBundle(
			[
				{ message: "feat: limit requests", files: { "src/index.ts": "a\nb\n" } },
				{
					message: `${headline}\n\n${body}`,
					files: { "src/index.ts": "a\nc\n", "logo.png": new Uint8Array([0, 1]) },
				},
			],
			(repository) => repository.history(),
		);

		expect(history).toEqual({
			total: 2,
			latest: [
				{
					headline: `${headline.slice(0, TITLE_CHARACTERS - 1)}…`,
					body: `${body.slice(0, COMMIT_BODY_CHARACTERS - 1)}…`,
					committedAt: (FIRST_COMMIT + 1) * MS_PER_SECOND,
					additions: 1,
					deletions: 1,
					changedFileCount: 2,
				},
				{
					headline: "feat: limit requests",
					body: null,
					committedAt: FIRST_COMMIT * MS_PER_SECOND,
					additions: 2,
					deletions: 0,
					changedFileCount: 1,
				},
			],
		});
	});

	it("gives null when the bucket holds no bundle", async () => {
		const use = vi.fn();

		const gone = "applications/0b6f/assessment/gone.bundle";
		expect(await withBundle({ key: gone }, use)).toBeNull();
		expect(use).not.toHaveBeenCalled();
	});
});
