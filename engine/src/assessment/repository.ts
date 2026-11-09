import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TITLE_CHARACTERS } from "@/assessment/criteria";
import { git, gitBytes } from "@/assessment/git";
import { cutCommitBody, parseCommitMessage } from "@/github/commit";
import { MAX_COMMITS } from "@/github/criteria";
import type { Commit, FileText } from "@/github/repository";
import type { TreeFile } from "@/github/tree";
import { truncateText } from "@/shared/text";

/**
 * Reading a repository from a bare clone, only as far as asked, no file checked out: its tree is
 * listed, the files asked for read in one `git cat-file --batch`, its history logged, and its HEAD
 * packed. Where the clone comes from is the caller's: an archive's bundle
 * (activities/assessment/repository.ts), or a path or URL (scripts/plan.ts).
 *
 *   const repository = openClone({ clone, folder });
 *   const files = await repository.tree();
 *   await repository.texts(files.slice(0, 2));
 */

/** A file of the tree, with the id git reads it by. */
export type TreeEntry = TreeFile & { oid: string };

/** The repository a bare clone holds. */
export type CloneReader = {
	/** Its files on the default branch, symbolic links and submodules left out. */
	tree(): Promise<TreeEntry[]>;
	/** The text of each file; a binary one, holding a NUL byte, is left out. */
	texts(files: readonly TreeEntry[]): Promise<FileText[]>;
	/** The latest commits on its default branch, at most MAX_COMMITS, and how many there are. */
	history(): Promise<{ latest: Commit[]; total: number }>;
	/** Its default branch, as a .tar.gz's bytes, leaving out the files at these paths. */
	packHead(left: readonly string[]): Promise<Uint8Array>;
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
 * Overrides, from the clone's info/attributes, what a repository's own .gitattributes asks of
 * `git archive`: `export-ignore` would leave a folder out of the archive, and `export-subst` would
 * rewrite a file's text, either of which the lines a plan points at may depend on.
 */
const ARCHIVE_EVERYTHING = "* -export-ignore -export-subst\n";

/**
 * The repository a bare clone holds at `clone`, `folder` taking what it writes. `signal` stops git,
 * as when the activity times out.
 */
export function openClone({
	clone,
	folder,
	signal,
}: {
	clone: string;
	folder: string;
	signal?: AbortSignal;
}): CloneReader {
	/** Runs git in the clone, and gives what it printed. */
	const runGit = (args: string[]) => git(["-C", clone, ...args], signal);
	return {
		tree: async () => parseTreeEntries(await runGit(["ls-tree", "-r", "-l", "-z", "HEAD"])),
		texts: async (files) => {
			const input = files.map(({ oid }) => `${oid}\n`).join("");
			const args = ["-C", clone, "cat-file", "--batch"];
			return parseFileTexts(files, await gitBytes({ args, input, signal }));
		},
		history: async () => {
			const [log, total] = await Promise.all([
				runGit(["log", `-n${MAX_COMMITS}`, `--format=${LOG_FORMAT}`, "--shortstat", "HEAD"]),
				runGit(["rev-list", "--count", "HEAD"]),
			]);
			return { latest: parseCommits(log), total: Number(total) };
		},
		packHead: async (left) => {
			await mkdir(join(clone, "info"), { recursive: true });
			await writeFile(join(clone, "info", "attributes"), ARCHIVE_EVERYTHING);
			const file = join(folder, "head.tar.gz");
			await runGit([
				"archive",
				"--format=tar.gz",
				`--output=${file}`,
				"HEAD",
				...buildExclusions(left),
			]);
			return readFile(file);
		},
	};
}

/**
 * What `git archive` takes to leave these paths out, each read literally, as a path may hold a
 * pathspec's special characters; nothing to leave out, nothing to take:
 *   ["model[1].bin"] → ["--", ".", ":(exclude,literal)model[1].bin"]
 *   []               → []
 */
function buildExclusions(left: readonly string[]): string[] {
	if (left.length === 0) return [];
	return ["--", ".", ...left.map((path) => `:(exclude,literal)${path}`)];
}

/**
 * The files `git ls-tree -r -l -z` lists, its size padded:
 *   "100644 blob 3b18e51    1200\tsrc/index.ts\0"
 *   → { path: "src/index.ts", bytes: 1200, oid: "3b18e51" }
 */
function parseTreeEntries(output: string): TreeEntry[] {
	return output.split("\0").flatMap((entry) => {
		const tab = entry.indexOf("\t");
		if (tab < 0) return [];
		/** The entry's mode, type, id and size, before its path. */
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
function parseFileTexts(files: readonly TreeEntry[], output: Buffer): FileText[] {
	const read: FileText[] = [];
	let offset = 0;
	for (const { path, bytes } of files) {
		/** The object's header, on its first line: its id, type and size. */
		const end = output.indexOf("\n", offset);
		if (end < 0) throw new Error(`git printed nothing for ${path}`);
		const [, type, size] = output.subarray(offset, end).toString().split(" ");
		if (type !== "blob") throw new Error(`git could not read ${path}`);

		/**
		 * Its contents, the size the header gave, and past them the newline git adds: a 9-byte file
		 * whose header ends at 14 starts at 15, and the next object at 15 + 9 + 1 = 25.
		 */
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
 *       additions: 20, deletions: 0, changedFileCount: 2 }
 */
function parseCommits(log: string): Commit[] {
	return log
		.split(RECORD)
		.slice(1)
		.map((record) => {
			const [time, text, stat] = record.split(UNIT);
			if (time === undefined || text === undefined || stat === undefined)
				throw new Error(`Unexpected commit in git's log: ${record}`);
			const stats = SHORTSTAT.exec(stat);
			const { headline, body } = parseCommitMessage(text);
			return cutCommitBody({
				headline: truncateText({ text: headline, max: TITLE_CHARACTERS }),
				body,
				committedAt: Number(time) * MS_PER_SECOND,
				additions: parseCount(stats?.at(2)),
				deletions: parseCount(stats?.at(3)),
				changedFileCount: parseCount(stats?.at(1)),
			});
		});
}

/** A count --shortstat printed; one it left out, as for no deletions or a merge, is 0. */
function parseCount(printed: string | undefined): number {
	if (printed === undefined) return 0;
	return Number(printed);
}
