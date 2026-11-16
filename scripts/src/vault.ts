/**
 * Fills this checkout's env files from our vault's local settings: what ./start.sh runs on every
 * start, so a new machine needs only its VAULT_TOKEN.
 *
 * Each env file is pulled on its own, for its workspace (its folder's: engine/.env is the engine
 * workspace's, as declared in /admin/vault) and only for the settings its example declares: each
 * gets the vault's value for that workspace, else the one for every workspace. The root .env has
 * no workspace, so it gets only the settings for every workspace.
 *
 * Each file is its own override (src/lib/resolve.ts): a setting it already holds a value for
 * stays, and only one it lacks, or holds empty, takes the vault's. With --skip-overrides, every
 * setting the vault has takes its value, whatever the file holds. Either way, a setting the vault
 * does not have is never touched: nothing set only locally is dropped. A file not made yet is made
 * from its example, every setting the vault has filled in.
 *
 * It prints which settings it set in which file, never their values. Without a token, or when the
 * vault cannot be reached, the files keep what they have, and the start goes on.
 *
 * Usage: pnpm -s --filter @xhire/scripts vault [--skip-overrides]
 *   reads VAULT_TOKEN (made in /admin/vault for local, alone or with other environments; it asks
 *   for local's only) and VAULT_URL from the root .env
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HOSTS_BY_ENVIRONMENT, safe } from "@xhire/common";
import { filter } from "remeda";

import { parseFlags } from "@/lib/args";
import { readEnv, writeEnv } from "@/lib/env";
import { pull } from "@/lib/pull";
import { resolve } from "@/lib/resolve";
import { ROOT } from "@/lib/root";

/** Where the vault is when the root .env does not say: web in production, https://xhire.net. */
const DEFAULT_VAULT_URL = HOSTS_BY_ENVIRONMENT.production.appUrlByDeployment.main;

/** The only environment a checkout pulls: production's or staging's settings never land here. */
const LOCAL = "local";

/** Env files are readable by their owner only: they hold secrets. */
const PRIVATE = 0o600;

/** An env file to fill. */
type Target = {
	/** The file, from the root: engine/.env. */
	file: string;
	/** The example declaring its settings: engine/.env.example. */
	example: string;
	/** The workspace it pulls for; null for the root .env, which pulls every workspace's only. */
	workspace: string | null;
};

/** Each env file filled: the root .env first, with no workspace; then each workspace's, by folder. */
const TARGETS: Target[] = [
	{ file: ".env", example: ".env.example", workspace: null },
	{ file: "engine/.env", example: "engine/.env.example", workspace: "engine" },
	{ file: "agents/.env", example: "agents/.env.example", workspace: "agents" },
	{ file: "web/.env.development.local", example: "web/.env.example", workspace: "web" },
	{
		file: "containers/.dev.vars",
		example: "containers/.dev.vars.example",
		workspace: "containers",
	},
];

/** Where the vault is, and the token pulling from it. */
type Source = {
	/** The vault's origin: https://xhire.net. */
	url: string;
	/** The root .env's VAULT_TOKEN. */
	token: string;
};

/**
 * A file's text, from the root; empty when there is no such file:
 *   ".env" → "VAULT_TOKEN=xv_3fA9…\n";  "missing/.env" → ""
 */
function readText(file: string): string {
	const full = path.join(ROOT, file);
	if (!existsSync(full)) return "";
	return readFileSync(full, "utf8");
}

/**
 * The vault's address: the root .env's VAULT_URL, or production's when it sets none:
 *   VAULT_URL=http://localhost:3000 → http://localhost:3000;  VAULT_URL= → https://xhire.net
 */
function readVaultUrl(valueByKey: ReadonlyMap<string, string>): string {
	const url = valueByKey.get("VAULT_URL");
	if (url === undefined || url === "") return DEFAULT_VAULT_URL;
	return url;
}

/** The vault the root .env points at, with its token; null without one (missing or empty). */
function readSource(valueByKey: ReadonlyMap<string, string>): Source | null {
	const token = valueByKey.get("VAULT_TOKEN");
	if (token === undefined || token === "") return null;
	return { url: readVaultUrl(valueByKey), token };
}

/**
 * The vault's local values of the names, for the file's workspace; none without a token, names to
 * ask for, or a pull.
 */
async function pullValues({
	source,
	target,
	names,
}: {
	source: Source | null;
	target: Target;
	names: string[];
}): Promise<Record<string, string>> {
	if (source === null || names.length === 0) return {};
	const pulled = await safe(
		pull({ url: source.url, token: source.token, env: LOCAL, workspace: target.workspace, names }),
	);
	if (pulled.errored()) {
		console.error(`${target.file}: could not pull the vault: ${pulled.error().message}`);
		return {};
	}

	/**
	 * What came back, kept only when it is local's: a vault from before tokens pulled several
	 * environments ignores `env` and answers with the token's own.
	 */
	const answer = pulled.unwrap();
	if (answer.env !== LOCAL) {
		console.error(`VAULT_TOKEN pulls ${answer.env}'s settings; a checkout takes only ${LOCAL}'s.`);
		return {};
	}
	return answer.values;
}

/**
 * Writes what the file takes from the vault, and says which settings. A file not made yet is made
 * from its example, if anything is to go in it; its example's sample values are not its own, so
 * the vault's take their place:
 *   engine/.env lacking ANTHROPIC_API_KEY, which the vault has → "engine/.env: ANTHROPIC_API_KEY"
 */
function fillFile({
	target,
	valueByName,
	replace,
}: {
	target: Target;
	valueByName: Readonly<Record<string, string>>;
	replace: boolean;
}): void {
	/** The file's text and settings as they are; its example's text, with none, before it is made. */
	const declared = readText(target.example);
	const made = existsSync(path.join(ROOT, target.file));
	const text = made ? readText(target.file) : declared;
	const heldByName = made ? readEnv(text) : new Map<string, string>();

	/** What changes, written over the file's text. */
	const names = readEnv(declared).keys();
	const changes = resolve({ names, valueByName, heldByName, replace });
	if (changes.size === 0) return;
	writeFileSync(path.join(ROOT, target.file), writeEnv(text, changes), { mode: PRIVATE });
	console.log(`${target.file}: ${[...changes.keys()].join(", ")}`);
}

/** Whether the vault's values replace the files' own, instead of only filling gaps. */
const flags = parseFlags("pnpm -s --filter @xhire/scripts vault [--skip-overrides]", {
	"skip-overrides": { type: "boolean", default: false },
});

/** The vault and its token, from the root .env; without one, nothing is pulled. */
const source = readSource(readEnv(readText(".env")));
if (source === null)
	console.log(
		`No VAULT_TOKEN in .env: make a token for local in ${DEFAULT_VAULT_URL}/admin/vault and put it there.`,
	);

/** Each file with an example, filled one after another, so what each prints stays with its file. */
const targets = filter(TARGETS, (target) => existsSync(path.join(ROOT, target.example)));
for (const target of targets) {
	const names = [...readEnv(readText(target.example)).keys()];
	const valueByName = await pullValues({ source, target, names });
	fillFile({ target, valueByName, replace: flags["skip-overrides"] });
}
