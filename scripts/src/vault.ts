/**
 * Fills this checkout's env files from our vault's local settings, and from the overrides in the
 * root .env: what ./start.sh runs on every start, so a new machine needs only its VAULT_TOKEN.
 *
 * Each file takes the settings its example declares (src/lib/resolve.ts): the root .env's value
 * when it sets one, else the vault's, else the file keeps its own. A file that lacks a setting,
 * or holds another value, takes the vault's; to keep a value of your own for this machine, set it
 * in the root .env. The root .env itself only takes, from the vault, settings it leaves empty.
 *
 * It prints which settings changed in which file, never their values. Without a token, or when
 * the vault cannot be reached, the files keep what they have, with the overrides applied, and the
 * start goes on.
 *
 * Usage: pnpm -s --filter @xhire/scripts vault
 *   reads VAULT_TOKEN (made in /admin/vault, for local) and VAULT_URL from the root .env
 */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { safeAsync } from "@xhire/common";

import { readEnv, writeEnv } from "@/lib/env";
import { pull } from "@/lib/pull";
import { resolve, setOnly } from "@/lib/resolve";

/** The repository's root, which every file below is relative to. */
const ROOT = path.resolve(import.meta.dirname, "../..");

/** Where the vault is when the root .env does not say. */
const DEFAULT_VAULT_URL = "https://xhire.net";

/** The only environment a checkout pulls: production's or staging's settings never land here. */
const LOCAL = "local";

/** Env files are readable by their owner only: they hold secrets. */
const PRIVATE = 0o600;

/** Each env file filled, beside the example declaring its settings: the root .env first. */
const FILES = [
	{ file: ".env", example: ".env.example" },
	{ file: "engine/.env", example: "engine/.env.example" },
	{ file: "agents/.env", example: "agents/.env.example" },
	{ file: "web/.env.development.local", example: "web/.env.example" },
	{ file: "containers/.dev.vars", example: "containers/.dev.vars.example" },
];

const overrides = setOnly(readEnv(readText(".env")));
const vault = await pulled(overrides);
for (const { file, example } of FILES) fill({ file, example, overrides, vault });

/** The vault's local settings, with the root .env's token; none without a token, or a pull. */
async function pulled(settings: ReadonlyMap<string, string>): Promise<Record<string, string>> {
	const token = settings.get("VAULT_TOKEN");
	if (token === undefined) {
		console.log("No VAULT_TOKEN in .env: the env files keep what they have.");
		return {};
	}
	const url = vaultUrl(settings);
	const result = await safeAsync(() => pull({ url, token }));
	if (result.errored()) {
		console.error(`Could not pull the vault: ${result.error().message}`);
		return {};
	}
	const { env, values } = result.unwrap();
	if (env !== LOCAL) {
		console.error(`VAULT_TOKEN pulls ${env}'s settings; a checkout takes only ${LOCAL}'s.`);
		return {};
	}
	console.log(`Pulled ${Object.keys(values).length} settings from the vault at ${url}.`);
	return values;
}

/** The vault's address: the root .env's VAULT_URL, or production's. */
function vaultUrl(settings: ReadonlyMap<string, string>): string {
	const url = settings.get("VAULT_URL");
	if (url === undefined) return DEFAULT_VAULT_URL;
	return url;
}

/**
 * Writes the file's changes, and says which they were. A file not made yet is made from its
 * example, if anything is to go in it; a file without an example is not ours to fill.
 */
function fill({
	file,
	example,
	overrides,
	vault,
}: {
	file: string;
	example: string;
	overrides: ReadonlyMap<string, string>;
	vault: Readonly<Record<string, string>>;
}): void {
	if (!existsSync(path.join(ROOT, example))) return;
	const declared = readText(example);
	const text = existsSync(path.join(ROOT, file)) ? readText(file) : declared;
	const changes = resolve({
		keys: readEnv(declared).keys(),
		overrides,
		vault,
		current: readEnv(text),
	});
	if (changes.size === 0) return;
	const updates = new Map([...changes].map(([key, change]) => [key, change.value]));
	writeFileSync(path.join(ROOT, file), writeEnv(text, updates), { mode: PRIVATE });
	const listed = [...changes].map(([key, change]) => `${key} (${change.source})`);
	console.log(`${file}: ${listed.join(", ")}`);
}

/** A file's text, from the root; empty when there is no such file. */
function readText(file: string): string {
	const full = path.join(ROOT, file);
	if (!existsSync(full)) return "";
	return readFileSync(full, "utf8");
}
