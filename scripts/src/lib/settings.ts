/**
 * Checks a workspace's settings, as the vault gave them (lib/pull.ts), against what its deploy
 * declares it runs with: each one there, not empty, and filed as the kind it must be (a secret,
 * which the vault never shows again, or a variable). Every problem is named at once, so one run
 * lists all there is to fix in /admin/vault:
 *
 *   findProblems({
 *     workspace: "containers",
 *     kindBySetting: { CLERK_SECRET_KEY: "secret", APIFY_TOKEN: "secret", GITHUB_TOKEN: "secret" },
 *     pull: { env: "production", workspace: "containers",
 *       values: { CLERK_SECRET_KEY: "", APIFY_TOKEN: "apify_api_9c…" },
 *       kinds: { CLERK_SECRET_KEY: "secret", APIFY_TOKEN: "variable" } },
 *   })
 *   → ["CLERK_SECRET_KEY is empty in the vault",
 *      "APIFY_TOKEN must be a secret in the vault, not a variable",
 *      "GITHUB_TOKEN is not in the vault's production settings for containers"]
 */

import type { VaultKind, VaultPull } from "@xhire/db/schemas";
import { entries } from "remeda";

/**
 * What is wrong with the pulled settings, one line per declared setting that cannot be used, in
 * the declaration's order; none when every one can.
 */
export function findProblems({
	workspace,
	kindBySetting,
	pull,
}: {
	/** The workspace the settings were pulled for, named in the problems: "containers". */
	workspace: string;
	/** Each setting the deploy runs with, by name, and the kind it must be filed as. */
	kindBySetting: Readonly<Record<string, VaultKind>>;
	/** What the vault gave. */
	pull: VaultPull;
}): string[] {
	return entries(kindBySetting).flatMap(([name, kind]) => {
		const problem = findProblem({ workspace, name, kind, pull });
		if (problem === null) return [];
		return [problem];
	});
}

/**
 * What is wrong with one setting, the first of: not pulled at all, empty, or filed as the other
 * kind; null when it can be used.
 *   GITHUB_TOKEN, not pulled          → "GITHUB_TOKEN is not in the vault's production settings for containers"
 *   CLERK_SECRET_KEY, ""              → "CLERK_SECRET_KEY is empty in the vault"
 *   APIFY_TOKEN, a variable           → "APIFY_TOKEN must be a secret in the vault, not a variable"
 *   STREAM_SECRET, "9f3a…", a secret  → null
 */
function findProblem({
	workspace,
	name,
	kind,
	pull,
}: {
	workspace: string;
	name: string;
	kind: VaultKind;
	pull: VaultPull;
}): string | null {
	const value = pull.values[name];
	const found = pull.kinds[name];
	if (value === undefined || found === undefined)
		return `${name} is not in the vault's ${pull.env} settings for ${workspace}`;
	if (value === "") return `${name} is empty in the vault`;
	if (found !== kind) return `${name} must be a ${kind} in the vault, not a ${found}`;
	return null;
}
