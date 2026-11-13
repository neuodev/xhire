/**
 * Runs the commands a release is made of, each from a folder of the repository, and stops the
 * release at the first that must succeed and fails, saying which.
 *
 *   runRequiredCommand({ command: ["pnpm", "lint"], cwd: ROOT })      → biome's output shown
 *   readCommandOutput({ command: [WRANGLER, "secret", "list"], cwd }) → what it printed, as text
 *   runQuietly({ command: ["docker", "info"], cwd: ROOT })            → whether Docker is running
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { CLOUDFLARE } from "@xhire/common";

import { ROOT } from "@/lib/root";

/** A command and its arguments: ["pnpm", "lint"]. */
export type Command = [command: string, ...args: string[]];

/** A command, the folder it runs from, and what it adds to this process's environment. */
type Invocation = {
	/** The command. */
	command: Command;
	/** The folder it runs from. */
	cwd: string;
	/** What it adds to this process's environment: { CI: "true" }. */
	env?: Record<string, string>;
};

/**
 * Wrangler, as the containers workspace installs it, for every Cloudflare step: the version its
 * wrangler.jsonc is written for.
 */
export const WRANGLER = path.join(ROOT, "containers/node_modules/.bin/wrangler");

/**
 * Wrangler asks before deleting a secret, and has no flag to skip the question; it answers yes
 * itself where no one could, which it tells by CI being set. Running the release is the decision,
 * so the steps that delete set it rather than stopping to ask.
 */
export const UNATTENDED = { CI: "true" };

/** Runs a command, its output shown; stops the release when it fails. */
export function runRequiredCommand(invocation: Invocation): void {
	const { status } = spawnCommand({ invocation, capture: false });
	if (status !== 0)
		stopRelease(`${describeCommand(invocation)} exited with ${status ?? "a signal"}`);
}

/**
 * Runs a command, its output shown, and says whether it succeeded, for a caller with something to
 * do before it stops (a secrets file to remove).
 */
export function runCommand(invocation: Invocation): boolean {
	const { status } = spawnCommand({ invocation, capture: false });
	return status === 0;
}

/** Runs a command and gives what it printed, its errors still shown; stops the release when it fails. */
export function readCommandOutput(invocation: Invocation): string {
	const { status, stdout } = spawnCommand({ invocation, capture: true });
	if (status !== 0)
		stopRelease(`${describeCommand(invocation)} exited with ${status ?? "a signal"}`);
	return stdout;
}

/** Runs a command with its output hidden, and says whether it succeeded: `docker info` → whether Docker is running. */
export function runQuietly(invocation: Invocation): boolean {
	const [command, ...args] = invocation.command;
	const result = spawnSync(command, args, {
		cwd: invocation.cwd,
		stdio: "ignore",
		env: buildEnvironment(invocation),
	});
	return result.status === 0;
}

/** Prints why the release stopped and exits with a failure. */
export function stopRelease(reason: string): never {
	console.error(`release stopped: ${reason}`);
	process.exit(1);
}

/** Prints the step the release is at, so its output reads as sections: "== Images". */
export function printSection(title: string): void {
	console.log(`\n== ${title}`);
}

/**
 * Runs a command; its output shown, or kept (`capture`) for the release to read. Every command gets
 * our account as CLOUDFLARE_ACCOUNT_ID: some of wrangler's commands ignore wrangler.jsonc's
 * account_id, and stop when the login reaches several accounts.
 *
 * A captured command gets no stdin: wrangler takes a terminal there as someone watching, and then
 * prints its progress on stdout ahead of what was asked, which no longer parses.
 *   stdin a terminal → "├ Listing\n│\n[{ "name": "temporal", … }]";  none → "[{ "name": … }]"
 */
function spawnCommand({ invocation, capture }: { invocation: Invocation; capture: boolean }): {
	status: number | null;
	stdout: string;
} {
	const [command, ...args] = invocation.command;
	const result = spawnSync(command, args, {
		cwd: invocation.cwd,
		stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
		encoding: "utf8",
		env: buildEnvironment(invocation),
	});
	return { status: result.status, stdout: result.stdout };
}

/** This process's environment, our account, and what the command adds. */
function buildEnvironment(invocation: Invocation): NodeJS.ProcessEnv {
	return { ...process.env, CLOUDFLARE_ACCOUNT_ID: CLOUDFLARE.account, ...invocation.env };
}

/**
 * A command as one line, for a message, its arguments after the program's own name:
 *   [".../node_modules/.bin/wrangler", "secret", "list"] → "wrangler secret list"
 */
function describeCommand(invocation: Invocation): string {
	const [command, ...args] = invocation.command;
	return [path.basename(command), ...args].join(" ");
}
