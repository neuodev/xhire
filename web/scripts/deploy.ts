/**
 * Deploys web to production: `pnpm web release`, from this machine (`pnpm scripts release` runs it),
 * or the deploy workflow (.github/workflows/deploy.yml), on every push to main. Its settings come
 * from our vault, production's for the web workspace, and nowhere else. Turbo runs the typecheck
 * and tests first. It is web's only way to production: a plain `wrangler deploy` would drop the
 * Worker's variables, which only the release sets.
 *
 *   1. Pulls the settings KIND_BY_SETTING names, and TOKEN, from the vault
 *      (GET /vault?env=production&workspace=web), with VAULT_TOKEN, the shell's or else the root
 *      .env's (a token pulling production, alone or with local), and checks them before anything
 *      is sent: every one there and of the kind KIND_BY_PULLED_NAME says. No address is among
 *      them: each is @xhire/common's hosts.ts, which the build reads as production's (NODE_ENV).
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
 *      (OWN_SECRETS), so the Worker holds exactly the vault's. A secret that has become a variable
 *      is deleted just before the deploy, as Cloudflare takes no variable and secret of one name:
 *      the running code goes without it for those seconds, once.
 *
 * With --check (`node scripts/deploy.ts --check`), it stops after step 1, having changed nothing:
 * the whole release (scripts/src/release.ts) checks web's settings so before deploying anything.
 *
 * Wrangler signs in with the vault's CLOUDFLARE_API_TOKEN (TOKEN), pulled in step 1 with the
 * settings but never sent to the Worker, wherever the release runs: the deploy workflow needs no
 * Cloudflare secret of its own, and this machine's `wrangler login` is not used. D1's commands
 * ignore wrangler.jsonc's account_id and stop when the token reaches several accounts, so every
 * step also gets the account as CLOUDFLARE_ACCOUNT_ID.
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
const KIND_BY_SETTING: Record<string, VaultKind> = {
	NEXT_PUBLIC_MIXPANEL_TOKEN: "variable",
	GOOGLE_CLIENT_ID: "variable",
	LIVEKIT_API_KEY: "secret",
	LIVEKIT_API_SECRET: "secret",
	TEMPORAL_API_KEY: "secret",
	CODEC_SECRET: "secret",
	STREAM_SECRET: "secret",
	GITHUB_TOKEN: "secret",
	GOOGLE_CLIENT_SECRET: "secret",
};

/**
 * The release's own Cloudflare login, a secret in the vault (D1 Edit, Workers Scripts Edit): it is
 * pulled and checked with KIND_BY_SETTING's, but handed only to wrangler's steps, never to the
 * Worker.
 */
const TOKEN = "CLOUDFLARE_API_TOKEN";

/**
 * Everything the release pulls, by name, and the kind each must be in the vault: the Worker's
 * settings and TOKEN.
 *   { NEXT_PUBLIC_MIXPANEL_TOKEN: "variable", …, GOOGLE_CLIENT_SECRET: "secret",
 *     CLOUDFLARE_API_TOKEN: "secret" }
 */
const KIND_BY_PULLED_NAME: Record<string, VaultKind> = { ...KIND_BY_SETTING, [TOKEN]: "secret" };

/**
 * The Worker's secrets that are its own, not the vault's, which the release leaves alone: VAULT_KEY
 * seals the vault itself, so it cannot be kept in it (set with `wrangler secret put VAULT_KEY`).
 */
const OWN_SECRETS = ["VAULT_KEY"];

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

/** The secrets file's mode, as an octal Unix permission: read and write for its owner only. */
const OWNER_ONLY_MODE = 0o600;

/**
 * The options commander parsed, which it types loosely, so they are checked here:
 *   --check → { check: true };  none → { check: false }
 */
const OptionsSchema = z.strictObject({ check: z.boolean() });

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

/** The Worker's settings from the vault, each's value by its name, split by how the Worker gets it. */
type Settings = { valueByVariable: Record<string, string>; valueBySecret: Record<string, string> };

/** A command and its arguments, run from web/. */
type Command = [command: string, ...args: string[]];

/** What a command left: its exit status (null when a signal stopped it) and its kept output. */
type Outcome = { status: number | null; stdout: string | null };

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

/** The Cloudflare account every wrangler step runs against. */
const accountId = readAccountId();

/**
 * 1. Production's settings and wrangler's token, pulled and checked; with --check, nothing more.
 */
const pull = await pullSettings(findVault());
checkPull(pull);
const settings = splitWorkerSettings(pull);
const token = readToken(pull);
if (options.check) {
	console.log(
		`web: production's settings are all in the vault (${Object.keys(KIND_BY_PULLED_NAME).join(", ")})`,
	);
	process.exit(0);
}

/** 2–4. The migrations, the build with the variables, and no .env value left in the Worker. */
DATABASES.forEach(migrateDatabase);
runStep(["opennextjs-cloudflare", "build"], settings.valueByVariable);
writeFileSync(NEXT_ENV, EMPTY_NEXT_ENV);

/**
 * 5–6. The Worker's secrets the vault no longer gives it; those that are variables now go before
 * the deploy, the rest after it.
 *   Worker: NEXT_PUBLIC_MIXPANEL_TOKEN, CODEC_SECRET, OLD_KEY, VAULT_KEY; vault:
 *   NEXT_PUBLIC_MIXPANEL_TOKEN a variable, CODEC_SECRET a secret → NEXT_PUBLIC_MIXPANEL_TOKEN
 *   deleted before, OLD_KEY after, VAULT_KEY kept
 */
const stale = listWorkerSecrets().filter(
	(name) => !(name in settings.valueBySecret) && !OWN_SECRETS.includes(name),
);
const clashing = stale.filter((name) => name in settings.valueByVariable);
clashing.forEach(deleteWorkerSecret);
deployWorker(settings);
stale.filter((name) => !clashing.includes(name)).forEach(deleteWorkerSecret);

/** The Cloudflare account wrangler.jsonc deploys to; stops when it names none. */
function readAccountId(): string {
	const id = unstable_readConfig({ config: "wrangler.jsonc" }).account_id;
	if (id === undefined) fail("wrangler.jsonc has no account_id");
	return id;
}

/**
 * Where to pull from: VAULT_TOKEN and VAULT_URL from the shell (the deploy workflow's), else the
 * root .env's; production's vault when neither names one. Stops without a token.
 *   shell VAULT_TOKEN=xv_1, root .env VAULT_TOKEN=xv_2, no VAULT_URL →
 *   { url: "https://xhire.net", token: "xv_1" }
 */
function findVault(): Source {
	const rootEnv = readRootEnv();
	const token = findFirstSet(process.env.VAULT_TOKEN, rootEnv.VAULT_TOKEN);
	if (token === null) fail("no VAULT_TOKEN; put one pulling production in the root .env");
	const url = findFirstSet(process.env.VAULT_URL, rootEnv.VAULT_URL);
	if (url === null) return { url: DEFAULT_VAULT_URL, token };
	return { url, token };
}

/** The root .env's settings; none when there is no such file (the deploy workflow's checkout). */
function readRootEnv(): Record<string, string | undefined> {
	const file = path.join(ROOT, ".env");
	if (!existsSync(file)) return {};
	return parseEnv(readFileSync(file, "utf8"));
}

/**
 * The first of the values that is set and not empty; null when none is.
 *   (undefined, "", "xv_2") → "xv_2";  (undefined, "") → null
 */
function findFirstSet(...values: (string | undefined)[]): string | null {
	const found = values.find((value) => value !== undefined && value !== "");
	if (found === undefined) return null;
	return found;
}

/**
 * Production's settings for web, as the vault gives them, each with its kind; stops when the
 * vault cannot be reached, refuses, or answers for another environment (a vault from before tokens
 * pulled several, which ignores ?env=).
 */
async function pullSettings({ url, token }: Source): Promise<VaultPull> {
	/**
	 * The pull's address, naming everything the release needs:
	 *   https://xhire.net/vault?env=production&workspace=web&names=NEXT_PUBLIC_MIXPANEL_TOKEN,…
	 */
	const address = new URL(route("vault"), url);
	address.searchParams.set("env", PRODUCTION);
	address.searchParams.set("workspace", WORKSPACE);
	address.searchParams.set("names", Object.keys(KIND_BY_PULLED_NAME).join(","));

	/** The vault's answer, or why it could not be had. */
	const response = await safe(() =>
		fetch(address, {
			headers: { Authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(PULL_TIMEOUT_MS),
		}),
	);
	if (response.errored()) fail(`the vault at ${url} is unreachable: ${response.error().message}`);
	const answer = response.unwrap();
	const body: unknown = await answer.json();
	if (!answer.ok) fail(`the vault at ${url} answered ${answer.status}: ${readRefusal(body)}`);

	/** The answer as a pull of production's settings, or the release stops. */
	const parsed = VaultPullSchema.safeParse(body);
	if (!parsed.success)
		fail(`the vault at ${url} answered without the settings' kinds; deploy it first`);
	if (parsed.data.env !== PRODUCTION)
		fail(`the vault gave ${parsed.data.env}'s settings, not production's`);
	return parsed.data;
}

/** Why the vault refused, as it said; its whole answer when it did not say. */
function readRefusal(body: unknown): string {
	const refusal = RefusalSchema.safeParse(body);
	if (refusal.success) return refusal.data.error;
	return JSON.stringify(body);
}

/**
 * Stops the release unless every name KIND_BY_PULLED_NAME names is in the pull and of its kind,
 * naming every problem at once.
 *   GITHUB_TOKEN missing, CODEC_SECRET a variable →
 *   "GITHUB_TOKEN is not in the vault's production settings for web
 *    CODEC_SECRET must be a secret in the vault, not a variable"
 */
function checkPull(pull: VaultPull): void {
	const problems = Object.entries(KIND_BY_PULLED_NAME).flatMap(([name, kind]) =>
		listProblems({ name, kind, found: pull.kinds[name] }),
	);
	if (problems.length > 0) fail(problems.join("\n"));
}

/**
 * What is wrong with one name in the vault: missing, or of the other kind; nothing when right.
 *   GITHUB_TOKEN, secret, undefined → ["GITHUB_TOKEN is not in the vault's production settings …"]
 *   CODEC_SECRET, secret, variable  → ["CODEC_SECRET must be a secret in the vault, not a variable"]
 */
function listProblems({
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

/**
 * The Worker's settings from a checked pull, split into variables and secrets: KIND_BY_SETTING's
 * names only, so TOKEN never reaches the Worker.
 *   { NEXT_PUBLIC_MIXPANEL_TOKEN: "9c4e…", CODEC_SECRET: "…", CLOUDFLARE_API_TOKEN: "…" } →
 *   { valueByVariable: { NEXT_PUBLIC_MIXPANEL_TOKEN: "9c4e…" }, valueBySecret: { CODEC_SECRET: "…" } }
 */
function splitWorkerSettings(pull: VaultPull): Settings {
	const entries = Object.entries(pull.values).filter(([name]) => name in KIND_BY_SETTING);
	return {
		valueByVariable: Object.fromEntries(
			entries.filter(([name]) => KIND_BY_SETTING[name] === "variable"),
		),
		valueBySecret: Object.fromEntries(
			entries.filter(([name]) => KIND_BY_SETTING[name] === "secret"),
		),
	};
}

/** Wrangler's token from a checked pull; stops if the vault left it out all the same. */
function readToken(pull: VaultPull): string {
	const value = pull.values[TOKEN];
	if (value === undefined) fail(`${TOKEN} is not in the vault's ${PRODUCTION} settings for web`);
	return value;
}

/** The names of the Worker's secrets now, as `wrangler secret list` prints them. */
function listWorkerSecrets(): string[] {
	const outcome = runCommand({
		command: ["wrangler", "secret", "list"],
		env: {},
		capture: true,
	});
	const stdout = outcome.stdout;
	if (outcome.status !== 0 || stdout === null)
		fail(`wrangler secret list exited with ${outcome.status ?? "a signal"}`);
	const parsed = safe(() => z.array(WorkerSecretSchema).parse(JSON.parse(stdout)));
	if (parsed.errored())
		fail(`wrangler secret list printed something else: ${parsed.error().message}`);
	return parsed.unwrap().map((secret) => secret.name);
}

/** Applies the migrations a database lacks, without asking; stops the release when it fails. */
function migrateDatabase(database: string): void {
	runStep(["wrangler", "d1", "migrations", "apply", database, "--remote"], UNATTENDED);
}

/** Deletes one of the Worker's secrets, without asking; stops the release when it fails. */
function deleteWorkerSecret(name: string): void {
	runStep(["wrangler", "secret", "delete", name], UNATTENDED);
}

/**
 * Deploys the built Worker with its variables and secrets in one version. The secrets file is
 * removed whether the deploy succeeds or not, before the release stops on a failure.
 *   opennextjs-cloudflare deploy --secrets-file '/tmp/xhire-release-3f9a/secrets.json'
 *     --var 'NEXT_PUBLIC_MIXPANEL_TOKEN:9c4e…' …
 */
function deployWorker(settings: Settings): void {
	/** The secrets, in a file only this user can read. */
	const folder = mkdtempSync(path.join(tmpdir(), "xhire-release-"));
	const file = path.join(folder, "secrets.json");
	writeFileSync(file, JSON.stringify(settings.valueBySecret), { mode: OWNER_ONLY_MODE });

	/**
	 * Each variable as a --var flag, quoted for OpenNext's shell:
	 *   { GOOGLE_CLIENT_ID: "123.apps" } → ["--var", "'GOOGLE_CLIENT_ID:123.apps'"]
	 */
	const flags = Object.entries(settings.valueByVariable).flatMap(([name, value]) => [
		"--var",
		quoteForShell(`${name}:${value}`),
	]);
	const command: Command = [
		"opennextjs-cloudflare",
		"deploy",
		"--secrets-file",
		quoteForShell(file),
		...flags,
	];
	const outcome = runCommand({ command, env: {}, capture: false });
	rmSync(folder, { recursive: true, force: true });
	if (outcome.status !== 0)
		fail(`opennextjs-cloudflare deploy exited with ${outcome.status ?? "a signal"}`);
}

/**
 * A value as one word for a POSIX shell: OpenNext runs wrangler through one, joining the arguments
 * it is given with spaces, so each must arrive quoted. In single quotes nothing is special but a
 * single quote, which closes them, is escaped, and opens them again.
 *   NEXT_PUBLIC_MIXPANEL_TOKEN:9c4e → 'NEXT_PUBLIC_MIXPANEL_TOKEN:9c4e';  it's → 'it'\''s'
 */
function quoteForShell(value: string): string {
	return `'${value.replaceAll("'", `'\\''`)}'`;
}

/** Runs a step, its output shown, stopping the release when it fails. */
function runStep(command: Command, env: Record<string, string>): void {
	const outcome = runCommand({ command, env, capture: false });
	if (outcome.status !== 0)
		fail(`${command.join(" ")} exited with ${outcome.status ?? "a signal"}`);
}

/**
 * Runs a command from web/, signed in with the vault's token, with the account and what the step
 * adds to the environment; its output shown, or kept (`capture`) for the release to read (null
 * when shown).
 */
function runCommand({
	command: [command, ...args],
	env,
	capture,
}: {
	command: Command;
	env: Record<string, string>;
	capture: boolean;
}): Outcome {
	const result = spawnSync(command, args, {
		stdio: capture ? ["inherit", "pipe", "inherit"] : "inherit",
		encoding: "utf8",
		env: { ...process.env, ...env, CLOUDFLARE_ACCOUNT_ID: accountId, [TOKEN]: token },
	});
	return { status: result.status, stdout: result.stdout };
}

/** Prints why the release stopped and exits with a failure. */
function fail(reason: string): never {
	console.error(`release stopped: ${reason}`);
	process.exit(1);
}
