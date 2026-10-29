import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { safeAsync } from "@xhire/common";

import { git } from "@/assessment/git";

/**
 * A repository archived whole, as one file: `git clone --bare` copies every branch and tag, and
 * HEAD, its default branch; `git bundle create --all` packs them, so `git clone repo.bundle` gives
 * it back, checked out. Not `--mirror`, which copies GitHub's refs/pull/* too, forks' code in them.
 *
 *   await bundle("https://github.com/galal/rate-limiter")   // the bundle's bytes
 */

/**
 * The repository at `source` as a bundle's bytes; null for an empty one, which has nothing to
 * bundle. `signal` stops git, as when the activity times out. The clone lives in a temporary
 * folder, deleted whatever happens.
 */
export async function bundle(source: string, signal?: AbortSignal): Promise<Uint8Array | null> {
	const folder = await mkdtemp(path.join(tmpdir(), "bundle-"));
	const result = await safeAsync(() => create({ source, folder, signal }));
	await rm(folder, { recursive: true, force: true });
	return result.unwrap();
}

/** Clones `source` into `folder` and bundles it there: null when it has no branch or tag. */
async function create({
	source,
	folder,
	signal,
}: {
	source: string;
	folder: string;
	signal: AbortSignal | undefined;
}): Promise<Uint8Array | null> {
	const clone = path.join(folder, "repo.git");
	await git(["clone", "--bare", "--quiet", source, clone], signal);
	const refs = await git(["-C", clone, "for-each-ref", "--count=1"], signal);
	if (refs.trim() === "") return null;
	const file = path.join(folder, "repo.bundle");
	await git(["-C", clone, "bundle", "create", "--quiet", file, "--all"], signal);
	return await readFile(file);
}
