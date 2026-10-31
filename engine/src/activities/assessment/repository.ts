import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { safeAsync } from "@xhire/common";

import { cutBody } from "@/activities/github/repository";
import { message } from "@/activities/github/schema";
import { TITLE_CHARACTERS } from "@/assessment/criteria";
import { git, gitBytes } from "@/assessment/git";
import { downloadObject } from "@/clients/r2";
import { MAX_COMMITS } from "@/github/criteria";
import type { Commit, FileText } from "@/github/repository";
import type { TreeFile } from "@/github/tree";
import { cut } from "@/screening/job";

/**
 * Reading a submitted repository from its archive's git bundle (assessment/bundle.ts), only as
 * far as asked: the bundle is streamed from R2 into a temporary folder and cloned bare there, no
 * file checked out; then its tree is listed, the files asked for read in one `git cat-file
 * --batch`, and its history logged. The folder is deleted whatever happens.
 *
 *   await withBundle({ key: "applications/0b6f…/assessment/repo.bundle" }, async (repository) => {
 *     const files = await repository.tree();
 *     return repository.texts(files.slice(0, 2));
 *   });
 */

/** A file of the tree, with the id git reads it by. */
export type TreeEntry = TreeFile & { oid: string };

/** The repository a bundle holds, cloned, to read while `withBundle` keeps it. */
export type Repository = {
	/** Its files on the default branch, symbolic links and submodules left out. */
	tree(): Promise<TreeEntry[]>;
	/** The text of each file; a binary one, holding a NUL byte, is left out. */
	texts(files: readonly TreeEntry[]): Promise<FileText[]>;
	/** The latest commits on its default branch, at most MAX_COMMITS, and how many there are. */
	history(): Promise<{ latest: Commit[]; total: number }>;
};

/** The mode git gives a symbolic link: its target is not the candidate's text. */
const SYMLINK_MODE = "120000";

/** ASCII's record and unit separators, which the log's format writes as %x1e and %x1f. */
const RECORD = "\x1e";
const UNIT = "\x1f";

/** Each commit's time in seconds and its message, separated; --shortstat's line follows. */
const LOG_FORMAT = "%x1e%ct%x1f%B%x1f";

/**
 * --shortstat's line, " 3 files changed, 20 insertions(+), 4 deletions(-)", either count left out
 * when it is 0.
 */
const SHORTSTAT = /(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?/u;

/** Milliseconds in a second: git logs a commit's time in seconds. */
const MS_PER_SECOND = 1000;

/**
 * Runs `use` on the repository bundled under `key` in the bucket; null when the bucket holds no
 * such bundle. `signal` stops git, as when the activity times out.
 */
export async function withBundle<T>(
	{ key, signal }: { key: string; signal?: AbortSignal },
	use: (repository: Repository) => Promise<T>,
): Promise<T | null> {
	const folder = await mkdtemp(join(tmpdir(), "submission-"));
	const result = await safeAsync(() => open({ key, folder, signal, use }));
	await rm(folder, { recursive: true, force: true });
	return result.unwrap();
}

/** Downloads the bundle into `folder`, clones it bare there, and runs `use` on the clone. */
async function open<T>({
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
	if (!(await downloadObject({ key, file: bundle, signal }))) return null;
	const clone = join(folder, "repo.git");
	await git(["clone", "--bare", "--quiet", bundle, clone], signal);
	const run = (args: string[]) => git(["-C", clone, ...args], signal);
	return use({
		tree: async () => treeEntries(await run(["ls-tree", "-r", "-l", "-z", "HEAD"])),
		texts: async (files) => {
			const input = files.map(({ oid }) => `${oid}\n`).join("");
			const args = ["-C", clone, "cat-file", "--batch"];
			return texts(files, await gitBytes({ args, input, signal }));
		},
		history: async () => {
			const [log, total] = await Promise.all([
				run(["log", `-n${MAX_COMMITS}`, `--format=${LOG_FORMAT}`, "--shortstat", "HEAD"]),
				run(["rev-list", "--count", "HEAD"]),
			]);
			return { latest: commits(log), total: Number(total) };
		},
	});
}

/**
 * The files `git ls-tree -r -l -z` lists, its size padded:
 *   "100644 blob 3b18e51    1200\tsrc/index.ts\0"
 *   → { path: "src/index.ts", bytes: 1200, oid: "3b18e51" }
 */
function treeEntries(output: string): TreeEntry[] {
	return output.split("\0").flatMap((entry) => {
		const tab = entry.indexOf("\t");
		if (tab < 0) return [];
		const [mode, type, oid, size] = entry.slice(0, tab).split(/\s+/u);
		if (type !== "blob" || mode === SYMLINK_MODE || oid === undefined) return [];
		return [{ path: entry.slice(tab + 1), bytes: Number(size), oid }];
	});
}

/**
 * The files' texts from `git cat-file --batch`, which prints each object asked for, in order, as
 * a header, its contents and a newline:
 *   "3b18e51 blob 9\n# Limiter\n" → { path: "README.md", text: "# Limiter", bytes: 9 }
 */
function texts(files: readonly TreeEntry[], output: Buffer): FileText[] {
	const read: FileText[] = [];
	let offset = 0;
	for (const { path, bytes } of files) {
		const end = output.indexOf("\n", offset);
		if (end < 0) throw new Error(`git printed nothing for ${path}`);
		const [, type, size] = output.subarray(offset, end).toString().split(" ");
		if (type !== "blob") throw new Error(`git could not read ${path}`);
		const start = end + 1;
		offset = start + Number(size) + 1;
		const content = output.subarray(start, offset - 1);
		if (!content.includes(0)) read.push({ path, text: content.toString("utf8"), bytes });
	}
	return read;
}

/**
 * The commits git logs in LOG_FORMAT, each followed by its --shortstat line, none for a merge,
 * their headlines cut at TITLE_CHARACTERS and bodies at COMMIT_BODY_CHARACTERS:
 *   RECORD 1761900000 UNIT feat: limit requests\n UNIT \n 2 files changed, 20 insertions(+)\n
 *   → { headline: "feat: limit requests", body: null, committedAt: 1761900000000,
 *       additions: 20, deletions: 0, files: 2 }
 */
function commits(log: string): Commit[] {
	return log
		.split(RECORD)
		.slice(1)
		.map((record) => {
			const [time, text, stat] = record.split(UNIT);
			if (time === undefined || text === undefined || stat === undefined)
				throw new Error(`Unexpected commit in git's log: ${record}`);
			const stats = SHORTSTAT.exec(stat);
			const { headline, body } = message(text);
			return cutBody({
				headline: cut(headline, TITLE_CHARACTERS),
				body,
				committedAt: Number(time) * MS_PER_SECOND,
				additions: count(stats?.at(2)),
				deletions: count(stats?.at(3)),
				files: count(stats?.at(1)),
			});
		});
}

/** A count --shortstat printed; one it left out, as for no deletions or a merge, is 0. */
function count(printed: string | undefined): number {
	if (printed === undefined) return 0;
	return Number(printed);
}
