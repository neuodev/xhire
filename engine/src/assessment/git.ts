import { execFile } from "node:child_process";
import { promisify } from "node:util";

/**
 * Running git, to archive a submitted repository and read it back. `signal` stops git, as when
 * the activity times out.
 */

const execFileAsync = promisify(execFile);

/** git never asks for credentials: a repository gone private fails at once, not on a prompt. */
const GIT_ENV = { ...process.env, GIT_TERMINAL_PROMPT: "0" };

/**
 * The most git may print, in bytes, past Node's 1 MiB default: ls-tree prints some 110 bytes a
 * file, so 64 MiB lists about 600,000 files.
 */
const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

/** Runs git with `args`, and gives what it printed. */
export async function git(args: string[], signal?: AbortSignal): Promise<string> {
	const { stdout } = await execFileAsync("git", args, {
		env: GIT_ENV,
		signal,
		maxBuffer: MAX_OUTPUT_BYTES,
	});
	return stdout;
}

/**
 * Runs git with `args`, writing `input` to it, and gives what it printed as bytes, as
 * `git cat-file --batch` prints files' raw contents.
 */
export async function gitBytes({
	args,
	input,
	signal,
}: {
	args: string[];
	input: string;
	signal?: AbortSignal;
}): Promise<Buffer> {
	const running = execFileAsync("git", args, {
		env: GIT_ENV,
		signal,
		maxBuffer: MAX_OUTPUT_BYTES,
		encoding: "buffer",
	});
	const { stdin } = running.child;
	if (stdin === null) throw new Error("git took no input");
	// git exiting early closes the pipe; its exit fails `running` with the reason.
	stdin.on("error", () => {});
	stdin.end(input);
	const { stdout } = await running;
	return stdout;
}
