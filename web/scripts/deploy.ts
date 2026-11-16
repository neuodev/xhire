/**
 * Deploys web to production: `pnpm web release`, from this machine (`pnpm scripts release` runs it),
 * or the deploy workflow (.github/workflows/deploy.yml), when run by hand. Its settings come from our vault,
 * production's for the web workspace, and nowhere else. Turbo runs the typecheck and tests first.
 * It is web's only way to production: a plain `wrangler deploy` would drop the Worker's variables,
 * which only the release sets.
 *
 *   1. Pulls the settings SETTINGS names from the vault (GET /vault?env=production&workspace=web),
 *      with VAULT_TOKEN, the shell's or else the root .env's (a token pulling production, alone or
 *      with local), and checks them before anything is sent: every one there and of the kind
 *      SETTINGS says, Clerk's keys the production instance's. No address is among them: each is
 *      @xhire/common's hosts.ts, which the build reads as production's (NODE_ENV).
 *   2. Applies the database migrations to each deployment's database (DATABASES), main's and
 *      preview's, so the new code never runs against an old schema on either, without asking first
 *      (UNATTENDED). One Worker serves both, on the same settings: production's in the vault.
 *   3. Builds, the variables in the build's environment: Next bakes NEXT_PUBLIC_* into the browser
 *      bundle, and a value set there wins over any .env file's.
 *   4. Empties the values OpenNext compiled from .env files into the Worker (NEXT_ENV): it reads
 *      every .env* in web and in the repository's root, whose .env holds this machine's VAULT_TOKEN,
 *      and bundles them all. Production runs on the vault's values alone.
 *   5. Deploys the Worker with its variables (--var) and its secrets (--secrets-file), in one
 *      version, so the new code never starts without a value it reads. The secrets go through a
 *      file only this user can read, removed once the deploy is done.
 *   6. Deletes the Worker's secrets the vault no longer gives it, but those it keeps of its own
 *      (KEPT), so the Worker holds exactly the vault's. A secret that has become a variable is
 *      deleted just before the deploy, as Cloudflare takes no variable and secret of one name: the
 *      running code goes without it for those seconds, once.
 *
 * With --check (`node scripts/deploy.ts --check`), it stops after step 1, having changed nothing:
 * the whole release (scripts/src/release.ts) checks web's settings so before deploying anything.
 *
 * D1's commands ignore wrangler.jsonc's account_id and stop when the login reaches several
 * accounts, so every step gets it as CLOUDFLARE_ACCOUNT_ID.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseEnv } from "node:util";
import { route, safe } from "@xhire/common";
import { type VaultKind, type VaultPull, VaultPullSchema } from "@xhire/db/schemas";
import { Command as Program } from "commander";
import { unstable_readConfig } from "wrangler";
import { z } from "zod";

/**
 * The settings production's web runs with, by name, and the kind each must be in the vault: a
 * variable is set on the Worker in the clear (and, for NEXT_PUBLIC_*, baked into the browser
 * bundle); a secret is sent sealed and never shown again.
 */
const SETTINGS: Record<string, VaultKind> = {
	NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: "variable",
	NEXT_PUBLIC_MIXPANEL_TOKEN: "variable",
	MANAGEMENT_ORG_ID: "variable",
	CLERK_SECRET_KEY: "secret",
	LIVEKIT_API_KEY: "secret",
	LIVEKIT_API_SECRET: "secret",
	TEMPORAL_API_KEY: "secret",
	CODEC_SECRET: "secret",
	STREAM_SECRET: "secret",
	GITHUB_TOKEN: "secret",
};

/**
 * The Worker's secrets that are its own, not the vault's, which the release leaves alone: VAULT_KEY
 * seals the vault itself, so it cannot be kept in it (set with `wrangler secret put VAULT_KEY`).
 */
const KEPT = ["VAULT_KEY"];

/**
 * Each deployment's D1 database, by its name in wrangler.jsonc: both take every migration, as one
 * build of web runs on both (@xhire/common, DATABASE_BY_DEPLOYMENT).
 */
const DATABASES = ["xhire", "xhire-preview"];

/** The environment and workspace the release pulls. */
const PRODUCTION = "production";
const WORKSPACE = "web";

/** The repository's root, whose .env holds this machine's vault token. */
const ROOT = path.resolve(import.meta.dirname, "../..");

/** Where the vault is when neither the shell nor the root .env says. */
const DEFAULT_VAULT_URL = "https://xhire.net";

/** How long the vault has to answer, in milliseconds. */
const PULL_TIMEOUT_MS = 10_000;

/** What OpenNext compiles the .env files' values into, which the Worker loads into process.env. */
const NEXT_ENV = ".open-next/cloudflare/next-env.mjs";

/** NEXT_ENV with no values, for every mode the Worker could run in. */
const EMPTY_NEXT_ENV = [
	"export const production = {};",
	"export const development = {};",
	"export const test = {};",
	"",
].join("\n");

/** The secrets file is readable by its owner only. */
const PRIVATE = 0o600;

/**
 * The options commander parsed, which it types loosely, so they are checked here:
 *   --check → { check: true };  none → { check: false }
 */
const OptionsSchema = z.strictObject({ check: z.boolean() });

/**
 * Production's checked values: Clerk's must be production's, as a development key would be the
 * vault's mistake. Not strict: every other value goes as it is. No address is a setting (they are
 * @xhire/common's hosts.ts, by NODE_ENV), so none can point at this machine.
 *   CLERK_SECRET_KEY=sk_test_… → stops: "must be the production instance's key"
 *   CLERK_SECRET_KEY=sk_live_… → goes
 */
const ProductionSchema = z
	.object({
		NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z
			.string()
			.startsWith("pk_live_", "must be the production instance's key (pk_live_…)"),
		CLERK_SECRET_KEY: z
			.string()
			.startsWith("sk_live_", "must be the production instance's key (sk_live_…)"),
	})
	.catchall(z.string());

/** What the vault answers a request it refuses. */
const RefusalSchema = z.object({ error: z.string() });

/** One of the Worker's secrets, as `wrangler secret list` prints it. */
const WorkerSecretSchema = z.strictObject({ name: z.string(), type: z.string() });

/**
 * Wrangler asks before applying migrations or deleting a secret, and has no flag to skip the
 * question; it answers yes itself where no one could, which it tells by CI being set. Running the
 * release is the decision to do both, so those steps set it rather than stopping to ask.
 */
const UNATTENDED = { CI: "true" };

/** Where the vault is, and the token pulling from it. */
type Source = { url: string; token: string };

/** Production's settings, split by how the Worker gets them. */
type Settings = { variables: Record<string, string>; secrets: Record<string, string> };

/** A command and its arguments, run from web/. */
type Command = [command: string, ...args: string[]];

/**
 * Its command line, as commander parses it: no option deploys, --check only pulls and checks. Any
 * other option, or any argument, stops it with its usage before it does anything:
 *   node scripts/deploy.ts --check  → { check: true }
 *   node scripts/deploy.ts --chek   → "error: unknown option '--chek'"
 */
const options = OptionsSchema.parse(
	new Program()
		.name("deploy")
		.description("Deploys web to production with its settings from the vault.")
		.option("--check", "only pull and check production's settings, deploying nothing", false)
		.allowExcessArguments(false)
		.parse()
		.opts(),
);

const accountId = accountOf();

/** 1. Production's settings, pulled and checked; with --check, nothing more. */
const settings = checkedSettings(await pulled(sourceOf()));
if (options.check) {
	console.log(
		`web: production's settings are all in the vault (${Object.keys(SETTINGS).join(", ")})`,
	);
	process.exit(0);
}

/** 2–4. The migrations, the build with the variables, and no .env value left in the Worker. */
for (const database of DATABASES)
	step(["wrangler", "d1", "migrations", "apply", database, "--remote"], UNATTENDED);
step(["opennextjs-cloudflare", "build"], settings.variables);
writeFileSync(NEXT_ENV, EMPTY_NEXT_ENV);

/**
 * 5–6. The Worker's secrets the vault no longer gives it; those that are variables now go before
 * the deploy, the rest after it.
 *   Worker: MANAGEMENT_ORG_ID, CODEC_SECRET, OLD_KEY, VAULT_KEY; vault: MANAGEMENT_ORG_ID a
 *   variable, CODEC_SECRET a secret → MANAGEMENT_ORG_ID deleted before, OLD_KEY after, VAULT_KEY kept
 */
const stale = workerSecrets().filter((name) => !(name in settings.secrets) && !KEPT.includes(name));
const clashing = stale.filter((name) => name in settings.variables);
for (const name of clashing) step(["wrangler", "secret", "delete", name], UNATTENDED);
deploy(settings);
for (const name of stale.filter((each) => !clashing.includes(each)))
	step(["wrangler", "secret", "delete", name], UNATTENDED);

/** The Cloudflare account wrangler.jsonc deploys to; stops when it names none. */
function accountOf(): string {
	const id = unstable_readConfig({ config: "wrangler.jsonc" }).account_id;
	if (id === undefined) fail("wrangler.jsonc has no account_id");
	return id;
}

/**
 * Where to pull from: VAULT_TOKEN and VAULT_URL from the shell (the deploy workflow's), else the
 * root .env's; production's vault when neither names one. Stops without a token.
 */
function sourceOf(): Source {
	const file = readRootEnv();
	const token = firstSet(process.env.VAULT_TOKEN, file.VAULT_TOKEN);
	if (token === null) fail("no VAULT_TOKEN; put one pulling production in the root .env");
	const url = firstSet(process.env.VAULT_URL, file.VAULT_URL);
	if (url === null) return { url: DEFAULT_VAULT_URL, token };
	return { url, token };
}

/** The root .env's settings; none when there is no such file (the deploy workflow's checkout). */
function readRootEnv(): Record<string, string | undefined> {
	const file = path.join(ROOT, ".env");
	if (!existsSync(file)) return {};
	return parseEnv(readFileSync(file, "utf8"));
}

/** The first of the values that is set and not empty; null when none is. */
function firstSet(...values: (string | undefined)[]): string | null {
	const found = values.find((value) => value !== undefined && value !== "");
	if (found === undefined) return null;
	return found;
}

/**
 * Production's settings for web, as the vault gives them, each with its kind; stops when the
 * vault cannot be reached, refuses, or answers for another environment (a vault from before tokens
 * pulled several, which ignores ?env=).
 */
async function pulled({ url, token }: Source): Promise<VaultPull> {
	const address = new URL(route("vault"), url);
	address.searchParams.set("env", PRODUCTION);
	address.searchParams.set("workspace", WORKSPACE);
	address.searchParams.set("names", Object.keys(SETTINGS).join(","));
	const response = await safe(() =>
		fetch(address, {
			headers: { Authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(PULL_TIMEOUT_MS),
		}),
	);
	if (response.errored()) fail(`the vault at ${url} is unreachable: ${response.error().message}`);
	const answer = response.unwrap();
	const body: unknown = await answer.json();
	if (!answer.ok) fail(`the vault at ${url} answered ${answer.status}: ${reasonOf(body)}`);
	const pull = VaultPullSchema.safeParse(body);
	if (!pull.success)
		fail(`the vault at ${url} answered without the settings' kinds; deploy it first`);
	if (pull.data.env !== PRODUCTION)
		fail(`the vault gave ${pull.data.env}'s settings, not production's`);
	return pull.data;
}

/** Why the vault refused, as it said; its whole answer when it did not say. */
function reasonOf(body: unknown): string {
	const refusal = RefusalSchema.safeParse(body);
	if (refusal.success) return refusal.data.error;
	return JSON.stringify(body);
}

/**
 * Production's settings, split into variables and secrets, once every one SETTINGS names is there,
 * of its kind, and its value passes ProductionSchema; stops naming every problem at once.
 *   MANAGEMENT_ORG_ID missing, CODEC_SECRET a variable →
 *   "MANAGEMENT_ORG_ID is not in the vault's production settings for web
 *    CODEC_SECRET must be a secret in the vault, not a variable"
 */
function checkedSettings({ values, kinds }: VaultPull): Settings {
	const problems = Object.entries(SETTINGS).flatMap(([name, kind]) =>
		problemsOf({ name, kind, found: kinds[name] }),
	);
	if (problems.length > 0) fail(problems.join("\n"));
	const valid = ProductionSchema.safeParse(values);
	if (!valid.success) fail(`the vault's production settings:\n${z.prettifyError(valid.error)}`);
	const named = Object.entries(valid.data).filter(([name]) => name in SETTINGS);
	return {
		variables: Object.fromEntries(named.filter(([name]) => SETTINGS[name] === "variable")),
		secrets: Object.fromEntries(named.filter(([name]) => SETTINGS[name] === "secret")),
	};
}

/** What is wrong with one setting in the vault: missing, or of the other kind; nothing when right. */
function problemsOf({
	name,
	kind,
	found,
}: {
	name: string;
	kind: VaultKind;
	found: VaultKind | undefined;
}): string[] {
	if (found === undefined) return [`${name} is not in the vault's ${PRODUCTION} settings for web`];
	if (found !== kind) return [`${name} must be a ${kind} in the vault, not a ${found}`];
	return [];
}

/** The names of the Worker's secrets now, as `wrangler secret list` prints them. */
function workerSecrets(): string[] {
	const { status, stdout } = run({
		command: ["wrangler", "secret", "list"],
		env: {},
		capture: true,
	});
	if (status !== 0 || stdout === null)
		fail(`wrangler secret list exited with ${status ?? "a signal"}`);
	const parsed = safe(() => z.array(WorkerSecretSchema).parse(JSON.parse(stdout)));
	if (parsed.errored())
		fail(`wrangler secret list printed something else: ${parsed.error().message}`);
	return parsed.unwrap().map((secret) => secret.name);
}

/**
 * Deploys the built Worker with its variables and secrets in one version. The secrets file is
 * removed whether the deploy succeeds or not, before the release stops on a failure.
 *   opennextjs-cloudflare deploy --secrets-file '/tmp/xhire-release-3f9a/secrets.json'
 *     --var 'MANAGEMENT_ORG_ID:org_2x…' --var 'NEXT_PUBLIC_MIXPANEL_TOKEN:9c4e…' …
 */
function deploy({ variables, secrets }: Settings) {
	const folder = mkdtempSync(path.join(tmpdir(), "xhire-release-"));
	const file = path.join(folder, "secrets.json");
	writeFileSync(file, JSON.stringify(secrets), { mode: PRIVATE });
	const vars = Object.entries(variables).flatMap(([name, value]) => [
		"--var",
		shellQuoted(`${name}:${value}`),
	]);
	const command: Command = [
		"opennextjs-cloudflare",
		"deploy",
		"--secrets-file",
		shellQuoted(file),
		...vars,
	];
	const { status } = run({ command, env: {}, capture: false });
	rmSync(folder, { recursive: true, force: true });
	if (status !== 0) fail(`opennextjs-cloudflare deploy exited with ${status ?? "a signal"}`);
}

/**
 * A value as one word for a POSIX shell: OpenNext runs wrangler through one, joining the arguments
 * it is given with spaces, so each must arrive quoted. In single quotes nothing is special but a
 * single quote, which closes them, is escaped, and opens them again.
 *   MANAGEMENT_ORG_ID:org_2x → 'MANAGEMENT_ORG_ID:org_2x';  it's → 'it'\''s'
 */
function shellQuoted(value: string): string {
	return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** Runs a step, stopping the release when it fails. */
function step(command: Command, env: Record<string, string>) {
	const { status } = run({ command, env, capture: false });
	if (status !== 0) fail(`${command.join(" ")} exited with ${status ?? "a signal"}`);
}

/**
 * Runs a command from web/, with the account and what the step adds to the environment; its
 * output shown, or kept (`capture`) for the release to read (null when shown).
 */
function run({
	command: [command, ...args],
	env,
	capture,
}: {
	command: Command;
	env: Record<string, string>;
	capture: boolean;
}): { status: number | null; stdout: string | null } {
	const result = spawnSync(command, args, {
		stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit",
		encoding: "utf8",
		env: { ...process.env, ...env, CLOUDFLARE_ACCOUNT_ID: accountId },
	});
	return { status: result.status, stdout: result.stdout };
}

/** Prints why the release stopped and exits with a failure. */
function fail(reason: string): never {
	console.error(`release stopped: ${reason}`);
	process.exit(1);
}
