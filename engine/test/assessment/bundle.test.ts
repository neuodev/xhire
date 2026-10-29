import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { cleanUp, folder, git, repository } from "@test/git";
import { afterEach, describe, expect, it } from "vitest";

import { bundle } from "@/assessment/bundle";

afterEach(cleanUp);

/** A repository with a commit on main, a branch, a tag, and a pull request's ref as GitHub's. */
async function source(): Promise<string> {
	const made = await repository([
		{ message: "feat: limit requests", files: { "README.md": "# Rate limiter" } },
	]);
	await git(made, ["branch", "sliding-window"]);
	await git(made, ["tag", "v1"]);
	await git(made, ["update-ref", "refs/pull/1/head", "HEAD"]);
	return made;
}

describe("bundle", () => {
	it("bundles every branch and tag, and no pull request's ref, to clone checked out", async () => {
		const bytes = await bundle(await source());
		if (bytes === null) throw new Error("the repository should be bundled");
		const file = path.join(await folder(), "repo.bundle");
		await writeFile(file, bytes);

		const heads = await git(path.dirname(file), ["bundle", "list-heads", file]);

		expect(heads).toContain("refs/heads/main");
		expect(heads).toContain("refs/heads/sliding-window");
		expect(heads).toContain("refs/tags/v1");
		expect(heads).not.toContain("refs/pull/");
		const clone = path.join(await folder(), "clone");
		await git(path.dirname(file), ["clone", "--quiet", file, clone]);
		expect(await readFile(path.join(clone, "README.md"), "utf8")).toBe("# Rate limiter");
	});

	it("gives null for an empty repository", async () => {
		const empty = await folder();
		await git(empty, ["init", "--quiet"]);

		expect(await bundle(empty)).toBeNull();
	});

	it("fails for a repository it cannot read", async () => {
		await expect(bundle(path.join(await folder(), "missing"))).rejects.toThrow();
	});
});
