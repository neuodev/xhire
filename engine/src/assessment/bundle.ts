import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { safeAsync } from "@xhire/common";

/**
 * A repository archived whole, as one file: `git clone --bare` copies every branch and tag, and
 * HEAD, its default branch; `git bundle create --all` packs them, so `git clone repo.bundle` gives
 * it back, checked out. Not `--mirror`, which copies GitHub's refs/pull/* too, forks' code in them.
 *
 *   await bundle("https://github.com/galal/rate-limiter")   // the bundle's bytes
 */

const execFileAsync = promisify(execFile);

/** git never asks for credentials: a repository gone private fails at once, not on a prompt. */
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0" };

/**
 * The repository at `source` as a bundle's bytes; null for an empty one, which has nothing to
 * bundle. `signal` stops git, as when the activity times out. The clone lives in a temporary
 * folder, deleted whatever happens.
 */
export async function bundle(source: string, signal?: AbortSignal): Promise<Uint8Array | null> {
	const folder = await mkdtemp(path.join(tmpdir(), "bundle-"));
	const git = (args: string[]) => run(args, signal);
	const result = await safeAsync(() => pack({ source, folder, git }));
	await rm(folder, { recursive: true, force: true });
	return result.unwrap();
}

/** Clones `source` into `folder` and bundles it there: null when it has no branch or tag. */
async function pack({
	source,
	folder,
	git,
}: {
	source: string;
	folder: string;
	git: (args: string[]) => Promise<string>;
}): Promise<Uint8Array | null> {
	const clone = path.join(folder, "repo.git");
	await git(["clone", "--bare", "--quiet", source, clone]);
	const refs = await git(["-C", clone, "for-each-ref", "--count=1"]);
	if (refs.trim() === "") return null;
	const file = path.join(folder, "repo.bundle");
	await git(["-C", clone, "bundle", "create", "--quiet", file, "--all"]);
	return await readFile(file);
}

/** Runs git with `args`, stopped by `signal`, and gives what it printed. */
async function run(args: string[], signal: AbortSignal | undefined): Promise<string> {
	const { stdout } = await execFileAsync("git", args, { env: GIT_ENV, signal });
	return stdout;
}
