import { type ParseArgsOptionsConfig, parseArgs } from "node:util";
import { safe } from "@xhire/common";

/** The flags the options describe. Any other flag exits with the usage. */
export function flags<const T extends ParseArgsOptionsConfig>(usage: string, options: T) {
	const args = safe(() => parseArgs({ options }));
	if (args.errored()) {
		console.error(`${args.error().message}\nusage: ${usage}`);
		process.exit(1);
	}
	return args.unwrap().values;
}

/** Whether --remote was passed, for production rather than the local bindings `pnpm web dev` uses. */
export function remoteFlag(usage: string): boolean {
	return flags(usage, { remote: { type: "boolean", default: false } }).remote;
}
