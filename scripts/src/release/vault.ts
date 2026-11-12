/**
 * Production's settings from our vault, for a release: where the vault is, and each workspace's
 * settings pulled and checked before anything is deployed, so a missing one stops the release
 * while nothing has changed yet.
 *
 * The token is VAULT_TOKEN, the shell's or else the root .env's, and must pull production (alone or
 * with local); the vault is VAULT_URL's, else production's own.
 */

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { safe } from "@xhire/common";
import type { VaultKind } from "@xhire/db/schemas";

import { readEnv } from "@/lib/env";
import { pull } from "@/lib/pull";
import { ROOT } from "@/lib/root";
import { findProblems } from "@/lib/settings";
import { stopRelease } from "@/release/command";

/** Where the vault is when neither the shell nor the root .env says. */
const DEFAULT_VAULT_URL = "https://xhire.net";

/** The environment a release pulls: production's settings, and no other's. */
const PRODUCTION = "production";

/** Where the vault is, and the token pulling from it. */
export type Source = { url: string; token: string };

/**
 * Where to pull from: VAULT_TOKEN and VAULT_URL from the shell, else the root .env's; production's
 * vault when neither names one. Stops without a token.
 *   shell VAULT_TOKEN=xv_3f…, no VAULT_URL anywhere → { url: "https://xhire.net", token: "xv_3f…" }
 */
export function findVault(): Source {
	const file = readRootEnv();
	const token = pickFirstSet(process.env.VAULT_TOKEN, file.get("VAULT_TOKEN"));
	if (token === null) stopRelease("no VAULT_TOKEN; put one pulling production in the root .env");
	const url = pickFirstSet(process.env.VAULT_URL, file.get("VAULT_URL"));
	if (url === null) return { url: DEFAULT_VAULT_URL, token };
	return { url, token };
}

/**
 * A workspace's production settings, by name, once every one it declares is there, not empty, and
 * filed as its kind; stops naming every problem at once, or when the vault cannot be reached,
 * refuses, or answers for another environment (a vault from before tokens pulled several, which
 * ignores ?env=).
 *   containers, { REDIS_PASSWORD: "secret" } → { REDIS_PASSWORD: "4c1d…" }
 *   containers, REDIS_PASSWORD missing       → stops: "REDIS_PASSWORD is not in the vault's
 *                                              production settings for containers"
 */
export async function pullSettings({
	source,
	workspace,
	kindBySetting,
}: {
	source: Source;
	workspace: string;
	kindBySetting: Readonly<Record<string, VaultKind>>;
}): Promise<Record<string, string>> {
	const names = Object.keys(kindBySetting);
	const pulled = await safe(
		pull({ url: source.url, token: source.token, env: PRODUCTION, workspace, names }),
	);
	if (pulled.errored()) stopRelease(`${workspace}'s settings: ${pulled.error().message}`);
	const settings = pulled.unwrap();
	if (settings.env !== PRODUCTION)
		stopRelease(`the vault gave ${settings.env}'s settings, not production's`);
	const problems = findProblems({ workspace, kindBySetting, pull: settings });
	if (problems.length > 0)
		stopRelease(`${workspace}'s settings in the vault:\n${problems.join("\n")}`);
	console.log(`${workspace}: pulled ${names.join(", ")}`);
	return settings.values;
}

/** The root .env's settings; none when there is no such file. */
function readRootEnv(): Map<string, string> {
	const file = path.join(ROOT, ".env");
	if (!existsSync(file)) return new Map();
	return readEnv(readFileSync(file, "utf8"));
}

/** The first of the values that is set and not empty; null when none is. */
function pickFirstSet(...values: (string | undefined)[]): string | null {
	const found = values.find((value) => value !== undefined && value !== "");
	if (found === undefined) return null;
	return found;
}
