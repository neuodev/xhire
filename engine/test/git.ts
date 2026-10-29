import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";

/**
 * Git repositories for tests, in temporary folders: `cleanUp` deletes them, after each test.
 *
 *   afterEach(cleanUp);
 *   const bytes = await bundled([{ message: "feat: limit requests", files: { "README.md": "# Limiter" } }]);
 */

const execFileAsync = promisify(execFile);

/** The first commit's time, in seconds since the epoch; each next one is a second later. */
export const FIRST_COMMIT = 1_761_900_000;

/** The folders made since the last clean-up. */
const folders: string[] = [];

/** Deletes the folders made since the last clean-up. */
export async function cleanUp(): Promise<void> {
	await Promise.all(
		folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })),
	);
}

/** A new temporary folder. */
export async function folder(): Promise<string> {
	const made = await mkdtemp(path.join(tmpdir(), "git-test-"));
	folders.push(made);
	return made;
}

/** Runs git in `cwd`, as Galal, and gives what it printed. */
export async function git(
	cwd: string,
	args: string[],
	env: NodeJS.ProcessEnv = {},
): Promise<string> {
	const identity = ["-c", "user.name=Galal", "-c", "user.email=galal@xhire.net"];
	const { stdout } = await execFileAsync("git", [...identity, ...args], {
		cwd,
		env: { ...process.env, ...env },
	});
	return stdout;
}

/** A commit: its message, and the files it writes, by path. */
export type TestCommit = { message: string; files: Record<string, string | Uint8Array> };

/** A repository on main with these commits, in order, FIRST_COMMIT and on; its folder. */
export async function repository(commits: readonly TestCommit[]): Promise<string> {
	const source = await folder();
	await git(source, ["init", "--quiet", "--initial-branch=main"]);
	for (const [index, { message, files }] of commits.entries()) {
		for (const [file, content] of Object.entries(files)) {
			await mkdir(path.dirname(path.join(source, file)), { recursive: true });
			await writeFile(path.join(source, file), content);
		}
		await git(source, ["add", "."]);
		const date = `${FIRST_COMMIT + index} +0000`;
		await git(source, ["commit", "--quiet", "-m", message], { GIT_COMMITTER_DATE: date });
	}
	return source;
}

/** A repository with these commits, bundled whole: the bytes an archive keeps. */
export async function bundled(commits: readonly TestCommit[]): Promise<Uint8Array> {
	const source = await repository(commits);
	const file = path.join(await folder(), "repo.bundle");
	await git(source, ["bundle", "create", "--quiet", file, "--all"]);
	return await readFile(file);
}
