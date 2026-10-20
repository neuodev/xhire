/**
 * Deploys web to production from this machine: `pnpm web release`. It takes the deploy
 * workflow's steps (.github/workflows/deploy.yml) for when GitHub Actions cannot run them.
 * Turbo runs the typecheck and tests first.
 *
 *   1. Loads and checks .env.production.local, which `next build` reads: the values Next bakes
 *      into the browser bundle must be production's, or the live site gets the dev Clerk
 *      instance and no analytics.
 *   2. Checks .dev.vars, which holds production's server values, and sends them to the Worker
 *      as its secrets (`pnpm web secrets`): first, so the new code never starts without a value
 *      it reads. A value only this machine could use stops the release before anything is sent.
 *   3. Applies the database migrations, so the new code never runs against an old schema,
 *      without asking first (UNATTENDED).
 *   4. Builds and deploys the Worker.
 *
 * D1's commands ignore wrangler.jsonc's account_id and stop when the login reaches several
 * accounts, so every step gets it as CLOUDFLARE_ACCOUNT_ID, as the workflow does.
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { safe } from "@xhire/common";
import { unstable_readConfig } from "wrangler";
import { z } from "zod";

/** Production's build-time values; git ignores it. */
const ENV_FILE = ".env.production.local";

/** Production's server values, which become the Worker's secrets; git ignores it. */
const SECRETS_FILE = ".dev.vars";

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

/** The names a URL uses for this machine, which production cannot reach. */
const THIS_MACHINE = ["localhost", "127.0.0.1", "0.0.0.0", "[::1]"];

/**
 * The secrets the release checks before sending: Clerk's must be production's, and no value may
 * be an address on this machine, as a development value would be. Not strict: every other value
 * goes as it is.
 *   CLERK_SECRET_KEY=sk_test_…                   → stops: "must be the production instance's key"
 *   TEMPORAL_HTTP_URL=http://localhost:7243      → stops: "points at this machine"
 *   TEMPORAL_HTTP_URL=https://temporal.xhire.net → goes
 */
const SecretsEnv = z
	.object({
		CLERK_SECRET_KEY: z
			.string()
			.startsWith("sk_live_", "must be the production instance's key (sk_live_…)"),
	})
	.catchall(z.string().refine((value) => !onThisMachine(value), "points at this machine"));

/** A step: the command and its arguments, and what it adds to the environment it runs in. */
type Step = { run: [command: string, ...args: string[]]; env: Record<string, string> };

/**
 * Wrangler asks before applying migrations, and has no flag to skip the question; it answers yes
 * itself where no one could, which it tells by CI being set. Running the release is the decision
 * to apply them, so the step sets it rather than stopping to ask.
 */
const UNATTENDED = { CI: "true" };

/** Each step, run in order from web/. */
const STEPS: Step[] = [
	{ run: ["wrangler", "secret", "bulk", SECRETS_FILE], env: {} },
	{ run: ["wrangler", "d1", "migrations", "apply", "xhire", "--remote"], env: UNATTENDED },
	{ run: ["opennextjs-cloudflare", "build"], env: {} },
	{ run: ["opennextjs-cloudflare", "deploy"], env: {} },
];

/** Prints why the release stopped and exits with a failure, before anything else runs. */
function fail(reason: string): never {
	console.error(`release stopped: ${reason}`);
	process.exit(1);
}

/**
 * Whether the value is a URL on this machine.
 *   "http://localhost:7243" → true;  "https://xhire.net", "sk_live_…" → false
 */
function onThisMachine(value: string): boolean {
	const url = safe(() => new URL(value));
	if (url.errored()) return false;
	return THIS_MACHINE.includes(url.unwrap().hostname);
}

// A value already in the shell wins over the file's, as it does for `next build`.
const loaded = safe(() => process.loadEnvFile(ENV_FILE));
if (loaded.errored()) fail(`${ENV_FILE} is missing; write production's build values there`);

const env = BuildEnv.safeParse(process.env);
if (!env.success) fail(`${ENV_FILE}:\n${z.prettifyError(env.error)}`);

const secretsText = safe(() => readFileSync(SECRETS_FILE, "utf8"));
if (secretsText.errored()) fail(`${SECRETS_FILE} is missing; write production's secrets there`);

const secrets = SecretsEnv.safeParse(parseEnv(secretsText.unwrap()));
if (!secrets.success) fail(`${SECRETS_FILE}:\n${z.prettifyError(secrets.error)}`);

const accountId = unstable_readConfig({ config: "wrangler.jsonc" }).account_id;
if (accountId === undefined) fail("wrangler.jsonc has no account_id");

for (const step of STEPS) {
	const [command, ...args] = step.run;
	const { status } = spawnSync(command, args, {
		stdio: "inherit",
		env: { ...process.env, ...step.env, CLOUDFLARE_ACCOUNT_ID: accountId },
	});
	if (status !== 0) fail(`${[command, ...args].join(" ")} exited with ${status ?? "a signal"}`);
}
