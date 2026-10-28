import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

import { bundle } from "@/assessment/bundle";

const execFileAsync = promisify(execFile);

/** The folders a test made, deleted after it. */
const folders: string[] = [];

afterEach(async () => {
	await Promise.all(
		folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
	);
});

/** A new temporary folder. */
async function folder(): Promise<string> {
	const made = await mkdtemp(path.join(tmpdir(), "bundle-test-"));
	folders.push(made);
	return made;
}

/** Runs git in `cwd`, as Galal, and gives what it printed. */
async function git(cwd: string, args: string[]): Promise<string> {
	const identity = ["-c", "user.name=Galal", "-c", "user.email=galal@xhire.net"];
	const { stdout } = await execFileAsync("git", [...identity, ...args], { cwd });
	return stdout;
}

/** A repository with a commit on main, a branch, a tag, and a pull request's ref as GitHub's. */
async function repository(): Promise<string> {
	const source = await folder();
	await git(source, ["init", "--quiet", "--initial-branch=main"]);
	await writeFile(path.join(source, "README.md"), "# Rate limiter");
	await git(source, ["add", "."]);
	await git(source, ["commit", "--quiet", "-m", "feat: limit requests"]);
	await git(source, ["branch", "sliding-window"]);
	await git(source, ["tag", "v1"]);
	await git(source, ["update-ref", "refs/pull/1/head", "HEAD"]);
	return source;
}

describe("bundle", () => {
	it("bundles every branch and tag, and no pull request's ref, to clone checked out", async () => {
		const bytes = await bundle(await repository());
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
