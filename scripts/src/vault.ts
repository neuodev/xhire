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
import { safeAsync } from "@xhire/common";

import { readEnv, writeEnv } from "@/lib/env";
import { pull } from "@/lib/pull";
import { resolve } from "@/lib/resolve";

/** The repository's root, which every file below is relative to. */
const ROOT = path.resolve(import.meta.dirname, "../..");

/** Where the vault is when the root .env does not say. */
const DEFAULT_VAULT_URL = "https://xhire.net";

/** The only environment a checkout pulls: production's or staging's settings never land here. */
const LOCAL = "local";

/** Env files are readable by their owner only: they hold secrets. */
const PRIVATE = 0o600;

/** The flag that has the vault's values replace the files' own, instead of only filling gaps. */
const SKIP_OVERRIDES = "--skip-overrides";

/** An env file, the example declaring its settings, and the workspace it pulls for. */
type Target = { file: string; example: string; workspace: string | null };

/** Each env file filled: the root .env first, with no workspace; then each workspace's, by folder. */
const FILES: Target[] = [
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
type Source = { url: string; token: string };

const flags = process.argv.slice(2);
const unknown = flags.filter((flag) => flag !== SKIP_OVERRIDES);
if (unknown.length > 0) {
	console.error(`Unknown option ${unknown.join(", ")}; the only one is ${SKIP_OVERRIDES}.`);
	process.exit(1);
}
const skipOverrides = flags.includes(SKIP_OVERRIDES);
const source = sourceOf(readEnv(readText(".env")));
if (source === null)
	console.log(
		`No VAULT_TOKEN in .env: make a token for local in ${DEFAULT_VAULT_URL}/admin/vault and put it there.`,
	);
// One after another, so what each prints stays with its file.
for (const target of FILES) {
	if (!existsSync(path.join(ROOT, target.example))) continue;
	const names = [...readEnv(readText(target.example)).keys()];
	const vault = await pulled({ source, target, names });
	fill({ target, vault, skipOverrides });
}

/** The vault the root .env points at, with its token; null without one (missing or empty). */
function sourceOf(settings: ReadonlyMap<string, string>): Source | null {
	const token = settings.get("VAULT_TOKEN");
	if (token === undefined || token === "") return null;
	return { url: vaultUrl(settings), token };
}

/** The vault's address: the root .env's VAULT_URL, or production's when it sets none. */
function vaultUrl(settings: ReadonlyMap<string, string>): string {
	const url = settings.get("VAULT_URL");
	if (url === undefined || url === "") return DEFAULT_VAULT_URL;
	return url;
}

/**
 * The vault's local values of the names, for the file's workspace; none without a token, names to
 * ask for, or a pull.
 */
async function pulled({
	source,
	target,
	names,
}: {
	source: Source | null;
	target: Target;
	names: string[];
}): Promise<Record<string, string>> {
	if (source === null || names.length === 0) return {};
	const { url, token } = source;
	const { workspace } = target;
	const result = await safeAsync(() => pull({ url, token, env: LOCAL, workspace, names }));
	if (result.errored()) {
		console.error(`${target.file}: could not pull the vault: ${result.error().message}`);
		return {};
	}

	/**
	 * What came back, kept only when it is local's: a vault from before tokens pulled several
	 * environments ignores `env` and answers with the token's own.
	 */
	const { env, values } = result.unwrap();
	if (env !== LOCAL) {
		console.error(`VAULT_TOKEN pulls ${env}'s settings; a checkout takes only ${LOCAL}'s.`);
		return {};
	}
	return values;
}

/**
 * Writes what the file takes from the vault, and says which settings. A file not made yet is made
 * from its example, if anything is to go in it; its example's sample values are not its own, so
 * the vault's take their place.
 */
function fill({
	target,
	vault,
	skipOverrides,
}: {
	target: Target;
	vault: Readonly<Record<string, string>>;
	skipOverrides: boolean;
}): void {
	const { file, example } = target;
	const declared = readText(example);
	const made = existsSync(path.join(ROOT, file));
	const text = made ? readText(file) : declared;
	const current = made ? readEnv(text) : new Map<string, string>();
	const changes = resolve({ keys: readEnv(declared).keys(), vault, current, skipOverrides });
	if (changes.size === 0) return;
	writeFileSync(path.join(ROOT, file), writeEnv(text, changes), { mode: PRIVATE });
	console.log(`${file}: ${[...changes.keys()].join(", ")}`);
}

/** A file's text, from the root; empty when there is no such file. */
function readText(file: string): string {
	const full = path.join(ROOT, file);
	if (!existsSync(full)) return "";
	return readFileSync(full, "utf8");
}
