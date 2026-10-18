/**
 * Deploys web to production from this machine: `pnpm web release`. It takes the deploy
 * workflow's steps (.github/workflows/deploy.yml) for when GitHub Actions cannot run them.
 * Turbo runs the typecheck and tests first. The Worker's secrets are left as they are on
 * Cloudflare: nothing here runs `pnpm web secrets`, so .dev.vars never reaches production.
 *
 *   1. Loads and checks .env.production.local, which `next build` reads: the values Next bakes
 *      into the browser bundle must be production's, or the live site gets the dev Clerk
 *      instance and no analytics.
 *   2. Applies the database migrations, so the new code never runs against an old schema.
 *   3. Builds and deploys the Worker.
 *
 * D1's commands ignore wrangler.jsonc's account_id and stop when the login reaches several
 * accounts, so every step gets it as CLOUDFLARE_ACCOUNT_ID, as the workflow does.
 */

import { spawnSync } from "node:child_process";
import { safe } from "@xhire/common";
import { unstable_readConfig } from "wrangler";
import { z } from "zod";

/** Production's build-time values; git ignores it. Start from a copy of .dev.vars. */
const ENV_FILE = ".env.production.local";

/**
 * The values the build bakes in. Not strict: process.env holds the whole shell's environment
 * as well, and only these two are checked.
 */
const BuildEnv = z.object({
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

const env = BuildEnv.safeParse(process.env);
if (!env.success) fail(`${ENV_FILE}:\n${z.prettifyError(env.error)}`);

const accountId = unstable_readConfig({ config: "wrangler.jsonc" }).account_id;
if (accountId === undefined) fail("wrangler.jsonc has no account_id");

for (const [command, ...args] of STEPS) {
	const { status } = spawnSync(command, args, {
		stdio: "inherit",
		env: { ...process.env, CLOUDFLARE_ACCOUNT_ID: accountId },
	});
	if (status !== 0) fail(`${[command, ...args].join(" ")} exited with ${status ?? "a signal"}`);
}
