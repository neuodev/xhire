import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { bundled, cleanUp } from "@test/git";
import { readTarball } from "@test/tar";
import { type ApplicationId, ApplicationIdSchema, storage } from "@xhire/common";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { archiveHead, readArchivedPlanFiles } from "@/activities/assessment";

/** The local bucket the archive is kept in. */
const { put, bytes, stubEnv } = await localBucket("xhire");

beforeAll(stubEnv);

afterEach(cleanUp);

afterAll(() => {
	vi.unstubAllEnvs();
});

/** The application whose repository is archived. */
const APPLICATION = ApplicationIdSchema.parse("0b6f2c9e-1d3a-4c5b-8e7f-9a0b1c2d3e4f");

/** An application whose archive holds nothing. */
const EMPTY = ApplicationIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** Archives a repository of these files, under APPLICATION. */
async function archiveRepositoryWith(files: Record<string, string | Uint8Array>): Promise<void> {
	const bundle = await bundled([{ message: "feat: limit requests", files }]);
	put(`applications/${APPLICATION}/assessment/repo.bundle`, bundle);
}

describe("archiveHead", () => {
	/** Runs archiveHead as Temporal runs an activity, with its context. */
	const runArchiveHead = (applicationId: ApplicationId) =>
		new MockActivityEnvironment().run(archiveHead, applicationId);

	it("keeps the repository's HEAD as one .tar.gz, for the call to download once", async () => {
		const files = { "README.md": "# Limiter", "pnpm-lock.yaml": "lockfileVersion: 9" };
		await archiveRepositoryWith(files);

		const done = await runArchiveHead(APPLICATION);

		const kept = bytes(storage.applications.assessment.head(APPLICATION));
		if (kept === null) throw new Error("the archive should be kept");
		expect(done).toBe(true);
		expect(readTarball(kept)).toEqual(files);
	});

	it("says it did not when the archive holds no repository", async () => {
		const done = await runArchiveHead(EMPTY);

		expect(done).toBe(false);
		expect(bytes(storage.applications.assessment.head(EMPTY))).toBeNull();
	});
});

describe("readArchivedPlanFiles", () => {
	/** Runs readArchivedPlanFiles as Temporal runs an activity, with its context. */
	const runReadPlanFiles = (applicationId: ApplicationId) =>
		new MockActivityEnvironment().run(readArchivedPlanFiles, applicationId);

	it("reads what Sonnet reads: the readable files, whole, the README first", async () => {
		await archiveRepositoryWith({
			"src/index.ts": "export const limit = 10;\n",
			"README.md": "# Limiter",
			"pnpm-lock.yaml": "lockfileVersion: 9",
			"assets/logo.svg": "<svg />",
			".env": "SECRET=1",
			"src/blob.ts": new Uint8Array([104, 0, 105]),
		});

		const files = await runReadPlanFiles(APPLICATION);

		expect(files).toEqual([
			{ path: "README.md", text: "# Limiter", bytes: 9 },
			{ path: "src/index.ts", text: "export const limit = 10;\n", bytes: 25 },
		]);
	});

	it("gives null when the archive holds no repository", async () => {
		expect(await runReadPlanFiles(EMPTY)).toBeNull();
	});
});
