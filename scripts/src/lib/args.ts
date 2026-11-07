/**
 * The flags a script is run with, parsed from its command line; a flag it does not take exits
 * with its usage, so a typo never runs it against the wrong bucket.
 *   pnpm scripts leetcode:sync -- --remote → { remote: true }
 *   pnpm scripts leetcode:sync -- --remot  → exits: "Unknown option '--remot'" and the usage
 */

import { type ParseArgsOptionsConfig, parseArgs } from "node:util";
import { safe } from "@xhire/common";

/**
 * Parses the command line's flags as the options describe them; any other flag prints the error
 * and the usage, and exits.
 *   --remote, with { remote: { type: "boolean", default: false } } → { remote: true }
 */
export function parseFlags<const T extends ParseArgsOptionsConfig>(usage: string, options: T) {
	/** The command line parsed, or why it could not be: an unknown flag, a missing value. */
	const args = safe(() => parseArgs({ options }));
	if (args.errored()) {
		console.error(`${args.error().message}\nusage: ${usage}`);
		process.exit(1);
	}
	return args.unwrap().values;
}

/**
 * Parses whether --remote was passed, for production rather than the local bindings
 * `pnpm web dev` uses: `-- --remote` → true; no flag → false.
 */
export function parseRemote(usage: string): boolean {
	return parseFlags(usage, { remote: { type: "boolean", default: false } }).remote;
}
