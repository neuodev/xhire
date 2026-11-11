/**
 * Runs Terraform on the VPS with production's settings from our vault, the only place they come
 * from. Turbo checks and tests infra/ before a plan.
 *
 *   pnpm infra plan     plans, and saves the plan (PLAN) for apply
 *   pnpm infra apply    applies the saved plan, exactly as it was shown, then deletes it
 *   pnpm infra output   shows the outputs (the droplet's address, its hosts)
 *
 * Terraform's own arguments go after `--`: `pnpm infra plan -- -target=digitalocean_firewall.vps`.
 * Applying a saved plan is how a change is confirmed: Turbo does not pass a prompt's answer on, and
 * nothing is applied that was not shown first. A plan holds the secrets it sets, so it is kept
 * only until it is applied, and git ignores it.
 *
 *   1. Pulls the settings SETTINGS names from the vault (GET /vault?env=production&workspace=infra),
 *      with VAULT_TOKEN, the shell's or else the root .env's (a token pulling production, alone or
 *      with local), and checks them before Terraform sees any: every one there, not empty, and
 *      filed as the kind it must be.
 *   2. Runs `terraform init`, which reaches the state in R2 with the bucket's credentials.
 *   3. Runs the command asked for, the variables in its environment (TF_VAR_*), so none is ever
 *      written to a file or shown on a command line.
 *
 * It prints which settings it pulled, never their values.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { route, safe } from "@xhire/common";
import { type VaultKind, type VaultPull, VaultPullSchema } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * Each setting Terraform takes from the vault, by its name there, with the kind it must be filed
 * as: the tokens and keys secret, so the vault never shows them; the SSH lists plain variables.
 *   DIGITALOCEAN_TOKEN    read and write on DigitalOcean
 *   CLOUDFLARE_API_TOKEN  Zone Read and DNS Edit on xhire.net
 *   R2_ACCESS_KEY_ID,     an R2 API token with Object Read & Write on `xhire`, where the state is
 *   R2_SECRET_ACCESS_KEY
 *   SSH_PUBLIC_KEYS       the public keys that may log in as root, one per line
 *   SSH_SOURCES           the addresses (CIDR) that may reach SSH, one per line
 */
const SETTINGS: Record<string, VaultKind> = {
	DIGITALOCEAN_TOKEN: "secret",
	CLOUDFLARE_API_TOKEN: "secret",
	R2_ACCESS_KEY_ID: "secret",
	R2_SECRET_ACCESS_KEY: "secret",
	SSH_PUBLIC_KEYS: "variable",
	SSH_SOURCES: "variable",
};

/** The settings once checked: every one there, none empty, nothing else. */
const SettingsSchema = z.strictObject({
	DIGITALOCEAN_TOKEN: z.string().min(1),
	CLOUDFLARE_API_TOKEN: z.string().min(1),
	R2_ACCESS_KEY_ID: z.string().min(1),
	R2_SECRET_ACCESS_KEY: z.string().min(1),
	SSH_PUBLIC_KEYS: z.string().min(1),
	SSH_SOURCES: z.string().min(1),
});

/** The settings Terraform takes, checked. */
type Settings = z.infer<typeof SettingsSchema>;

/** What the vault answers a request it refuses. */
const RefusalSchema = z.object({ error: z.string() });

/** The environment and workspace this pulls: production's settings for infra, and no other's. */
const PRODUCTION = "production";
const WORKSPACE = "infra";

/** This workspace, where Terraform runs; the repository's root, whose .env holds the vault token. */
const INFRA = path.resolve(import.meta.dirname, "..");
const ROOT = path.resolve(INFRA, "..");

/** Where the vault is when neither the shell nor the root .env says. */
const DEFAULT_VAULT_URL = "https://xhire.net";

/** How long the vault has to answer, in milliseconds. */
const PULL_TIMEOUT_MS = 10_000;

/** The saved plan, in infra/, between a plan and its apply. */
const PLAN = "vps.tfplan";

/** Where to pull from: the vault's address and a token pulling production. */
type Source = { url: string; token: string };

/** What Terraform is run with, on top of this shell's environment. */
type TerraformEnv = {
	/** The state bucket's R2 key id, which the S3 backend reads as AWS's. */
	AWS_ACCESS_KEY_ID: string;
	/** The state bucket's R2 secret, which the S3 backend reads as AWS's. */
	AWS_SECRET_ACCESS_KEY: string;
	/** variables.tf's `tokens`, as JSON: `{"digitalocean":"dop_v1_…","cloudflare":"…"}`. */
	TF_VAR_tokens: string;
	/** variables.tf's `ssh`, as JSON: `{"keys":["ssh-ed25519 AAAA alice"],"sources":["203.0.113.7/32"]}`. */
	TF_VAR_ssh: string;
};

/**
 * What each command runs, after `terraform init`, with the arguments given after `--`:
 *   plan,  ["-target=x"] → terraform plan -input=false -out=vps.tfplan -target=x
 *   apply, []            → terraform apply -input=false vps.tfplan
 */
const RUN_BY_COMMAND = new Map<string, (args: string[]) => string[]>([
	["plan", (args) => ["plan", "-input=false", `-out=${PLAN}`, ...args]],
	["apply", (args) => ["apply", "-input=false", ...args, PLAN]],
	["output", (args) => ["output", ...args]],
]);

/**
 * The command asked for, and what it runs; stops on one this does not run, or an apply with no
 * saved plan to apply.
 */
const [command, ...args] = process.argv.slice(2);
const run = command === undefined ? undefined : RUN_BY_COMMAND.get(command);
if (run === undefined) fail(`name a command: ${[...RUN_BY_COMMAND.keys()].join(", ")}`);
const planned = existsSync(path.join(INFRA, PLAN));
if (command === "apply" && !planned)
	fail("no saved plan: run `pnpm infra plan` first, and read it");

/** The settings, checked before Terraform runs. */
const source = findVault();
const settings = checkSettings(await pullSettings(source));
console.log(`pulled ${Object.keys(SETTINGS).join(", ")} from ${source.url}`);

/** Terraform, run in this workspace: init, then the command; a plan applied is deleted. */
const env = buildTerraformEnv(settings);
const initialised = safe(() => runTerraform(["init", "-input=false"], env));
if (initialised.errored()) fail(initialised.error().message);
const ran = safe(() => runTerraform(run(args), env));
if (command === "apply") rmSync(path.join(INFRA, PLAN), { force: true });
if (ran.errored()) fail(ran.error().message);

/**
 * Where to pull from: VAULT_TOKEN and VAULT_URL from the shell, else the root .env's; production's
 * vault when neither names one. Stops without a token.
 */
function findVault(): Source {
	const file = readRootEnv();
	const token = pickFirstSet(process.env.VAULT_TOKEN, file.VAULT_TOKEN);
	if (token === null) fail("no VAULT_TOKEN; put one pulling production in the root .env");
	const url = pickFirstSet(process.env.VAULT_URL, file.VAULT_URL);
	if (url === null) return { url: DEFAULT_VAULT_URL, token };
	return { url, token };
}

/** The root .env's settings; none when there is no such file. */
function readRootEnv(): Record<string, string | undefined> {
	const file = path.join(ROOT, ".env");
	if (!existsSync(file)) return {};
	return parseEnv(readFileSync(file, "utf8"));
}

/** The first of the values that is set and not empty; null when none is. */
function pickFirstSet(...values: (string | undefined)[]): string | null {
	const found = values.find((value) => value !== undefined && value !== "");
	if (found === undefined) return null;
	return found;
}

/**
 * Production's settings for infra, as the vault gives them, each with its kind; stops when the
 * vault cannot be reached, refuses, or answers for another environment (a vault from before tokens
 * pulled several, which ignores ?env=).
 */
async function pullSettings({ url, token }: Source): Promise<VaultPull> {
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
	if (!answer.ok) fail(`the vault at ${url} answered ${answer.status}: ${readRefusal(body)}`);
	const pull = VaultPullSchema.safeParse(body);
	if (!pull.success) fail(`the vault at ${url} answered something else: ${JSON.stringify(body)}`);
	if (pull.data.env !== PRODUCTION)
		fail(`the vault gave ${pull.data.env}'s settings, not production's`);
	return pull.data;
}

/** Why the vault refused, as it said; its whole answer when it did not say. */
function readRefusal(body: unknown): string {
	const refusal = RefusalSchema.safeParse(body);
	if (refusal.success) return refusal.data.error;
	return JSON.stringify(body);
}

/**
 * The settings, once every one SETTINGS names is there, not empty, and filed as its kind; stops
 * naming every problem at once.
 *   SSH_SOURCES missing, DIGITALOCEAN_TOKEN a variable →
 *   "SSH_SOURCES is not in the vault's production settings for infra
 *    DIGITALOCEAN_TOKEN must be a secret in the vault, not a variable"
 */
function checkSettings({ values, kinds }: VaultPull): Settings {
	const problems = Object.entries(SETTINGS).flatMap(([name, kind]) =>
		findProblems({ name, kind, value: values[name], found: kinds[name] }),
	);
	if (problems.length > 0) fail(problems.join("\n"));
	return SettingsSchema.parse(values);
}

/** What is wrong with one setting as the vault gave it: nothing, or why it cannot be used. */
function findProblems({
	name,
	kind,
	value,
	found,
}: {
	name: string;
	kind: VaultKind;
	value: string | undefined;
	found: VaultKind | undefined;
}): string[] {
	if (value === undefined || found === undefined)
		return [`${name} is not in the vault's ${PRODUCTION} settings for ${WORKSPACE}`];
	if (value === "") return [`${name} is empty in the vault`];
	if (found !== kind) return [`${name} must be a ${kind} in the vault, not a ${found}`];
	return [];
}

/**
 * Terraform's environment: the state bucket's credentials, as the S3 backend reads AWS's, then
 * variables.tf's variables as JSON. The SSH settings are lists, one item per line in the vault:
 *   SSH_PUBLIC_KEYS "ssh-ed25519 AAAA alice\nssh-ed25519 BBBB bob", SSH_SOURCES "203.0.113.7/32"
 *   → TF_VAR_ssh '{"keys":["ssh-ed25519 AAAA alice","ssh-ed25519 BBBB bob"],"sources":["203.0.113.7/32"]}'
 */
function buildTerraformEnv(settings: Settings): TerraformEnv {
	return {
		AWS_ACCESS_KEY_ID: settings.R2_ACCESS_KEY_ID,
		AWS_SECRET_ACCESS_KEY: settings.R2_SECRET_ACCESS_KEY,
		TF_VAR_tokens: JSON.stringify({
			digitalocean: settings.DIGITALOCEAN_TOKEN,
			cloudflare: settings.CLOUDFLARE_API_TOKEN,
		}),
		TF_VAR_ssh: JSON.stringify({
			keys: splitLines(settings.SSH_PUBLIC_KEYS),
			sources: splitLines(settings.SSH_SOURCES),
		}),
	};
}

/**
 * A setting's lines, without blank ones or the spaces around each:
 *   "203.0.113.7/32\r\n\n  198.51.100.0/24 " → ["203.0.113.7/32", "198.51.100.0/24"]
 */
function splitLines(text: string): string[] {
	return text
		.split(/\r?\n/u)
		.map((line) => line.trim())
		.filter((line) => line !== "");
}

/** Runs Terraform in this workspace with the environment, its output shown; throws when it fails. */
function runTerraform(args: string[], env: TerraformEnv): void {
	const result = spawnSync("terraform", args, {
		cwd: INFRA,
		stdio: "inherit",
		env: { ...process.env, ...env },
	});
	if (result.status !== 0) throw new Error(`terraform ${args.join(" ")} failed`);
}

/** Prints why the run stopped and exits with a failure. */
function fail(reason: string): never {
	console.error(`infra stopped: ${reason}`);
	process.exit(1);
}
