/**
 * Deploys web to production from this machine: `pnpm web release`. It takes the deploy
 * workflow's steps (.github/workflows/deploy.yml) for when GitHub Actions cannot run them.
 * Turbo runs the typecheck and tests first. The Worker's secrets are left as they are on
 * Cloudflare: nothing here runs `pnpm web secrets`, so .dev.vars never reaches production.
 *
 *   1. Loads and checks .env.production.local, which `next build` reads: the values Next bakes
 *      into the browser bundle must be production's, or the live site gets the dev Clerk
 *      instance and no analytics. It also needs CLOUDFLARE_ACCOUNT_ID, there or in the shell.
 *   2. Applies the database migrations, so the new code never runs against an old schema.
 *   3. Builds and deploys the Worker.
 *
 * wrangler.jsonc names no account, and wrangler stops when the login reaches several, so every
 * step inherits CLOUDFLARE_ACCOUNT_ID from this process, as the workflow's steps do.
 */

import { spawnSync } from "node:child_process";
import { safe } from "@xhire/common";
import { z } from "zod";

/** Production's build-time values; git ignores it. Start from a copy of .dev.vars. */
const ENV_FILE = ".env.production.local";

/** A Cloudflare account id: 32 hex characters. */
const ACCOUNT_ID = /^[0-9a-f]{32}$/;

/**
 * The values the release needs: the account it deploys to, and the two the build bakes in.
 * Not strict: process.env holds the whole shell's environment as well, and only these three are
 * checked.
 */
const ReleaseEnv = z.object({
	CLOUDFLARE_ACCOUNT_ID: z
		.string()
		.regex(ACCOUNT_ID, "must be the id of the account that holds xhire.net"),
	NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z
		.string()
		.startsWith("pk_live_", "must be the production instance's key (pk_live_…)"),
	NEXT_PUBLIC_MIXPANEL_TOKEN: z.string().min(1, "must be the production project's token"),
});

/** Each step as the command and its arguments, run in order from web/. */
const STEPS: [command: string, ...args: string[]][] = [
	["wrangler", "d1", "migrations", "apply", "xhire", "--remote"],
	["opennextjs-cloudflare", "build"],
	["opennextjs-cloudflare", "deploy"],
];

/** Prints why the release stopped and exits with a failure, before anything else runs. */
function fail(reason: string): never {
	console.error(`release stopped: ${reason}`);
	process.exit(1);
}

// A value already in the shell wins over the file's, as it does for `next build`.
const loaded = safe(() => process.loadEnvFile(ENV_FILE));
if (loaded.errored()) fail(`${ENV_FILE} is missing; copy .dev.vars there and edit it`);

const env = ReleaseEnv.safeParse(process.env);
if (!env.success) fail(`${ENV_FILE}:\n${z.prettifyError(env.error)}`);

for (const [command, ...args] of STEPS) {
	const { status } = spawnSync(command, args, { stdio: "inherit" });
	if (status !== 0) fail(`${[command, ...args].join(" ")} exited with ${status ?? "a signal"}`);
}
