import { parseArgs } from "node:util";
import { safe } from "@xhire/common";

/**
 * Whether --remote was passed, for production rather than the local bindings `pnpm web dev`
 * uses. Any other flag exits with the usage.
 */
export function remoteFlag(usage: string): boolean {
	const args = safe(() => parseArgs({ options: { remote: { type: "boolean", default: false } } }));
	if (args.errored()) {
		console.error(`${args.error().message}\nusage: ${usage}`);
		process.exit(1);
	}
	return args.unwrap().values.remote;
}
