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
 *   2. Asks Cloudflare, through wrangler and the vault's Cloudflare token, for a credential to pull
 *      our Temporal image from its registry, good for REGISTRY_MINUTES.
 *   3. Before an apply, asks LiveKit for its rooms, and stops while any call is in progress: a
 *      delivery may restart LiveKit, which drops every call on it. The saved plan is kept, to apply
 *      once they end.
 *   4. Runs `terraform init`, which reaches the state in R2 with the bucket's credentials.
 *   5. Runs the command asked for, the variables in its environment (TF_VAR_*), so none is ever
 *      written to a file or shown on a command line.
 *
 * It prints which settings it pulled, never their values.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "node:util";
import { HOSTS_BY_ENVIRONMENT, route, safe } from "@xhire/common";
import { type VaultKind, type VaultPull, VaultPullSchema } from "@xhire/db/schemas";
import { Command as Program } from "commander";
import { RoomServiceClient } from "livekit-server-sdk";
import { z } from "zod";

/**
 * Each setting Terraform takes from the vault, by its name there, with the kind it must be filed
 * as: the tokens, keys and passwords secret, so the vault never shows them; the rest variables.
 *   DIGITALOCEAN_TOKEN       read and write on DigitalOcean
 *   CLOUDFLARE_API_TOKEN     Zone Read and DNS Edit on xhire.net, and Containers to pull from the
 *                            registry
 *   R2_ACCESS_KEY_ID,        an R2 API token with Object Read & Write on `xhire`: the state, and
 *   R2_SECRET_ACCESS_KEY     Temporal's archive
 *   SSH_PUBLIC_KEYS          the public keys that may log in as root, separated by commas
 *   POSTGRES_PASSWORD        Temporal's database user's
 *   REDIS_PASSWORD           Redis's, which Egress and the engine present too
 *   LIVEKIT_API_KEY,         what web, the agent and Egress sign LiveKit's tokens with, and an
 *   LIVEKIT_API_SECRET       apply lists LiveKit's rooms with
 *   TEMPORAL_JWKS            the public half of the key that signs TEMPORAL_API_KEY: its JWKS
 *                            file, base64-encoded (`base64 -i jwks.json`)
 *   WORKER_CONTROLLER_TOKEN  what the Worker Controller presents to the containers Worker
 *   TEMPORAL_UI_USER,        the username and password nginx asks for at temporal-ui.xhire.net
 *   TEMPORAL_UI_PASSWORD
 */
const SETTINGS: Record<string, VaultKind> = {
	DIGITALOCEAN_TOKEN: "secret",
	CLOUDFLARE_API_TOKEN: "secret",
	R2_ACCESS_KEY_ID: "secret",
	R2_SECRET_ACCESS_KEY: "secret",
	SSH_PUBLIC_KEYS: "variable",
	POSTGRES_PASSWORD: "secret",
	REDIS_PASSWORD: "secret",
	LIVEKIT_API_KEY: "secret",
	LIVEKIT_API_SECRET: "secret",
	TEMPORAL_JWKS: "variable",
	WORKER_CONTROLLER_TOKEN: "secret",
	TEMPORAL_UI_USER: "variable",
	TEMPORAL_UI_PASSWORD: "secret",
};

/** The settings once checked: every one there, none empty, nothing else. */
const SettingsSchema = z.strictObject({
	DIGITALOCEAN_TOKEN: z.string().min(1),
	CLOUDFLARE_API_TOKEN: z.string().min(1),
	R2_ACCESS_KEY_ID: z.string().min(1),
	R2_SECRET_ACCESS_KEY: z.string().min(1),
	SSH_PUBLIC_KEYS: z.string().min(1),
	POSTGRES_PASSWORD: z.string().min(1),
	REDIS_PASSWORD: z.string().min(1),
	LIVEKIT_API_KEY: z.string().min(1),
	LIVEKIT_API_SECRET: z.string().min(1),
	TEMPORAL_JWKS: z.string().min(1),
	WORKER_CONTROLLER_TOKEN: z.string().min(1),
	TEMPORAL_UI_USER: z.string().min(1),
	TEMPORAL_UI_PASSWORD: z.string().min(1),
});

/**
 * Cloudflare's registry credential, as `wrangler containers registries credentials --json` gives
 * it: { account_id: "71ff…", registry_host: "registry.cloudflare.com", username: "v1", password: "…" }.
 */
const RegistryCredentialSchema = z.strictObject({
	account_id: z.string().min(1),
	registry_host: z.string().min(1),
	username: z.string().min(1),
	password: z.string().min(1),
});

/** A credential to pull from Cloudflare's registry. */
type RegistryCredential = z.infer<typeof RegistryCredentialSchema>;

/**
 * Cloudflare's registry, where our Temporal image is. Its account is the Cloudflare token's one
 * account, which wrangler finds from the token; main.tf names it for the rest.
 */
const REGISTRY = "registry.cloudflare.com";

/**
 * How long a registry credential lasts, in minutes: long enough to read a plan and apply it, short
 * enough that one left behind is soon worthless.
 */
const REGISTRY_MINUTES = 60;

/** The settings Terraform takes, checked. */
type Settings = z.infer<typeof SettingsSchema>;

/**
 * Production's LiveKit, which an apply asks for its calls: wss://livekit.xhire.net, which the SDK
 * reaches over https.
 */
const LIVEKIT = HOSTS_BY_ENVIRONMENT.production.livekit;

/**
 * How long LiveKit has to list its rooms, in seconds. One that does not answer in time stops the
 * apply, as calls may be going on that it could not see.
 */
const LIVEKIT_TIMEOUT_SECONDS = 10;

/**
 * A request to LiveKit that nothing answered at its address, so no call can be going on there:
 * its host has no DNS record yet (ENOTFOUND, before the first apply), or nothing listens on it
 * (ECONNREFUSED, the droplet's nginx down). Loose, as Node's network errors carry more than this
 * reads (errno, syscall, hostname):
 *   TypeError("fetch failed", { cause: { code: "ENOTFOUND", hostname: "livekit.xhire.net" } }) → matches
 *   TwirpError("unauthorized", 401), a timeout → does not
 */
const UnreachableSchema = z.looseObject({
	cause: z.looseObject({ code: z.enum(["ENOTFOUND", "ECONNREFUSED"]) }),
});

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
	/** variables.tf's `ssh`, as JSON: `{"keys":["ssh-ed25519 AAAA galal"]}`. */
	TF_VAR_ssh: string;
	/**
	 * variables.tf's `services`, as JSON:
	 * `{"postgres":"…","redis":"…","livekit":{"key":"…","secret":"…"},"jwks":"eyJrZXlzIjpb…","wake":"…",
	 * "temporal":{"ui":{"user":"galal","password":"…"}}}`.
	 */
	TF_VAR_services: string;
	/** variables.tf's `r2`, as JSON: `{"key":"…","secret":"…"}`. */
	TF_VAR_r2: string;
	/** variables.tf's `registry`, as JSON: `{"username":"v1","password":"…"}`. */
	TF_VAR_registry: string;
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
 * The command and Terraform's arguments, as commander parsed them, which it types loosely:
 *   ["apply", []] → { command: "apply", args: [] }
 */
const CommandLineSchema = z.strictObject({ command: z.string(), args: z.array(z.string()) });

/** The options commander parsed: --skip-livekit → { skipLivekit: true }; none → false. */
const OptionsSchema = z.strictObject({ skipLivekit: z.boolean() });

/**
 * Its command line, as commander parses it: the command, --skip-livekit, and Terraform's own
 * arguments, which commander does not know and so hands on as they are:
 *   apply --skip-livekit                   → { command: "apply", skipLivekit: true, args: [] }
 *   plan -replace=digitalocean_droplet.vps → { command: "plan", skipLivekit: false,
 *                                              args: ["-replace=digitalocean_droplet.vps"] }
 */
const program = new Program()
	.name("terraform")
	.description("Runs Terraform on the VPS with production's settings from the vault.")
	.argument("<command>", [...RUN_BY_COMMAND.keys()].join(", "))
	.argument("[args...]", "Terraform's own arguments")
	.option(
		"--skip-livekit",
		"apply without asking LiveKit for its calls first, when it is not up to answer",
		false,
	)
	.allowUnknownOption()
	.parse();
const commandLine = CommandLineSchema.parse({
	command: program.processedArgs.at(0),
	args: program.processedArgs.at(1),
});
const options = OptionsSchema.parse(program.opts());

/** What the command runs; stops on one this does not run, or an apply with no saved plan. */
const run = RUN_BY_COMMAND.get(commandLine.command);
if (run === undefined) fail(`name a command: ${[...RUN_BY_COMMAND.keys()].join(", ")}`);
const applying = commandLine.command === "apply";
const planned = existsSync(path.join(INFRA, PLAN));
if (applying && !planned) fail("no saved plan: run `pnpm infra plan` first, and read it");

/**
 * The settings, checked; for an apply, no call in progress on LiveKit, unless --skip-livekit says
 * not to ask (a LiveKit not up yet, whose address times out); then a registry credential, before
 * Terraform runs.
 */
const source = findVault();
const settings = checkSettings(await pullSettings(source));
console.log(`pulled ${Object.keys(SETTINGS).join(", ")} from ${source.url}`);
if (applying && options.skipLivekit)
	console.log("not asking LiveKit for its calls (--skip-livekit)");
if (applying && !options.skipLivekit) await ensureNoCalls(settings);
const registry = safe(() => mintRegistryCredential(settings.CLOUDFLARE_API_TOKEN));
if (registry.errored()) fail(registry.error().message);

/**
 * Terraform, run in this workspace: init, then the command. The saved plan is deleted once
 * applied, and when planning fails: Terraform still saves a plan that errored, which an apply
 * would only refuse ("Cannot apply incomplete plan"), so the next apply says to plan again instead.
 *   plan fails  → vps.tfplan deleted
 *   plan passes → vps.tfplan kept for apply
 *   apply       → vps.tfplan deleted, whether it passed or not
 */
const env = buildTerraformEnv(settings, registry.unwrap());
const initialised = safe(() => runTerraform(["init", "-input=false"], env));
if (initialised.errored()) fail(initialised.error().message);
const ran = safe(() => runTerraform(run(commandLine.args), env));
const planFailed = commandLine.command === "plan" && ran.errored();
if (applying || planFailed) rmSync(path.join(INFRA, PLAN), { force: true });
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
 *   SSH_PUBLIC_KEYS missing, DIGITALOCEAN_TOKEN a variable →
 *   "SSH_PUBLIC_KEYS is not in the vault's production settings for infra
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
 * Stops the apply while LiveKit holds any call: a delivery may restart it (a new image, a changed
 * secret), which drops them all. Every room counts, an interview's or a playground call's, as a
 * room is LiveKit's only trace of a call.
 *   rooms screening-interview-9c1e…, playground-call-4b2a… → stops: "LiveKit has calls in
 *     progress (screening-interview-9c1e…, playground-call-4b2a…) …"
 *   no rooms → goes on
 */
async function ensureNoCalls(settings: Settings): Promise<void> {
	const calls = await listCalls(settings);
	if (calls.length > 0)
		fail(
			[
				`LiveKit has calls in progress (${calls.join(", ")}), which an apply may drop.`,
				"Wait until they end, then run `pnpm infra apply` again: the saved plan is kept, and",
				`applies within ${REGISTRY_MINUTES} minutes of its making; plan again after that.`,
			].join("\n"),
		);
	console.log(`no calls in progress on ${LIVEKIT}`);
}

/**
 * The rooms LiveKit holds now, by name; none when nothing answers at its address
 * (UnreachableSchema), as no call can be going on there. Stops when LiveKit refuses (a key it does
 * not know) or does not answer in time, as calls may be going on that it could not list.
 *   rooms screening-interview-9c1e…, playground-call-4b2a… → ["screening-interview-9c1e…", "playground-call-4b2a…"]
 *   livekit.xhire.net with no DNS record yet → []
 */
async function listCalls(settings: Settings): Promise<string[]> {
	const livekit = new RoomServiceClient(
		LIVEKIT,
		settings.LIVEKIT_API_KEY,
		settings.LIVEKIT_API_SECRET,
		{ requestTimeout: LIVEKIT_TIMEOUT_SECONDS, failover: false },
	);
	const rooms = await safe(livekit.listRooms());
	if (rooms.errored()) return treatUnreachable(rooms.error());
	return rooms.unwrap().map((room) => room.name);
}

/**
 * No calls, when the error says nothing answered at LiveKit's address (UnreachableSchema);
 * otherwise stops with it.
 *   fetch failed, ENOTFOUND → [] and a note that LiveKit is not reachable
 *   TwirpError 401          → stops: "could not ask LiveKit for its calls: …"
 */
function treatUnreachable(error: Error): string[] {
	const unreachable = UnreachableSchema.safeParse(error);
	if (!unreachable.success) fail(`could not ask LiveKit for its calls: ${error.message}`);
	console.log(`nothing answers at ${LIVEKIT} (${unreachable.data.cause.code}): no calls to drop`);
	return [];
}

/**
 * A credential to pull from Cloudflare's registry, good for REGISTRY_MINUTES, from wrangler with
 * the Cloudflare token; throws when wrangler fails or answers something else.
 */
function mintRegistryCredential(token: string): RegistryCredential {
	const wrangler = path.join(INFRA, "node_modules", ".bin", "wrangler");
	const result = spawnSync(
		wrangler,
		[
			"containers",
			"registries",
			"credentials",
			REGISTRY,
			"--pull",
			`--expiration-minutes=${REGISTRY_MINUTES}`,
			"--json",
		],
		{
			encoding: "utf8",
			stdio: ["ignore", "pipe", "inherit"],
			env: { ...process.env, CLOUDFLARE_API_TOKEN: token },
		},
	);
	if (result.status !== 0) throw new Error(`wrangler gave no credential for ${REGISTRY}`);
	return RegistryCredentialSchema.parse(JSON.parse(result.stdout));
}

/**
 * Terraform's environment: the state bucket's credentials, as the S3 backend reads AWS's, then
 * variables.tf's variables as JSON. The SSH keys are a list, separated by commas in the vault:
 *   SSH_PUBLIC_KEYS "ssh-ed25519 AAAA galal,ssh-ed25519 BBBB bob"
 *   → TF_VAR_ssh '{"keys":["ssh-ed25519 AAAA galal","ssh-ed25519 BBBB bob"]}'
 */
function buildTerraformEnv(settings: Settings, registry: RegistryCredential): TerraformEnv {
	return {
		AWS_ACCESS_KEY_ID: settings.R2_ACCESS_KEY_ID,
		AWS_SECRET_ACCESS_KEY: settings.R2_SECRET_ACCESS_KEY,
		TF_VAR_tokens: JSON.stringify({
			digitalocean: settings.DIGITALOCEAN_TOKEN,
			cloudflare: settings.CLOUDFLARE_API_TOKEN,
		}),
		TF_VAR_ssh: JSON.stringify({
			keys: splitCommas(settings.SSH_PUBLIC_KEYS),
		}),
		TF_VAR_services: JSON.stringify({
			postgres: settings.POSTGRES_PASSWORD,
			redis: settings.REDIS_PASSWORD,
			livekit: { key: settings.LIVEKIT_API_KEY, secret: settings.LIVEKIT_API_SECRET },
			jwks: settings.TEMPORAL_JWKS,
			wake: settings.WORKER_CONTROLLER_TOKEN,
			temporal: {
				ui: { user: settings.TEMPORAL_UI_USER, password: settings.TEMPORAL_UI_PASSWORD },
			},
		}),
		TF_VAR_r2: JSON.stringify({
			key: settings.R2_ACCESS_KEY_ID,
			secret: settings.R2_SECRET_ACCESS_KEY,
		}),
		TF_VAR_registry: JSON.stringify({
			username: registry.username,
			password: registry.password,
		}),
	};
}

/**
 * A list kept in one setting, its items separated by commas, without empty ones or the spaces
 * around each:
 *   "ssh-ed25519 AAAA galal, ssh-ed25519 BBBB bob," → ["ssh-ed25519 AAAA galal", "ssh-ed25519 BBBB bob"]
 */
function splitCommas(text: string): string[] {
	return text
		.split(",")
		.map((item) => item.trim())
		.filter((item) => item !== "");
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
