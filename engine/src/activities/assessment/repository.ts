import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { safeAsync } from "@xhire/common";

import { git } from "@/assessment/git";
import { openClone, type Repository } from "@/assessment/repository";
import { downloadObject } from "@/clients/r2";

/**
 * Opening a submitted repository from its archive's git bundle (assessment/bundle.ts): the bundle is
 * streamed from R2 into a temporary folder and cloned bare there, for assessment/repository.ts to
 * read. The folder is deleted whatever happens.
 *
 *   await withBundle({ key: "applications/0b6f…/assessment/repo.bundle" }, async (repository) => {
 *     const files = await repository.tree();
 *     return repository.texts(files.slice(0, 2));
 *   });
 */

/**
 * Runs `use` on the repository bundled under `key` in the bucket; null when the bucket holds no
 * such bundle. `signal` stops git, as when the activity times out.
 */
export async function withBundle<T>(
	{ key, signal }: { key: string; signal?: AbortSignal },
	use: (repository: Repository) => Promise<T>,
): Promise<T | null> {
	const folder = await mkdtemp(join(tmpdir(), "submission-"));
	const result = await safeAsync(() => cloneBundle({ key, folder, signal, use }));
	await rm(folder, { recursive: true, force: true });
	return result.unwrap();
}

/** Downloads the bundle into `folder`, clones it bare there, and runs `use` on the clone. */
async function cloneBundle<T>({
	key,
	folder,
	signal,
	use,
}: {
	key: string;
	folder: string;
	signal: AbortSignal | undefined;
	use: (repository: Repository) => Promise<T>;
}): Promise<T | null> {
	const bundle = join(folder, "repo.bundle");
	const downloaded = await downloadObject({ key, file: bundle, signal });
	if (!downloaded) return null;
	const clone = join(folder, "repo.git");
	await git(["clone", "--bare", "--quiet", bundle, clone], signal);
	return use(openClone({ clone, folder, signal }));
}
