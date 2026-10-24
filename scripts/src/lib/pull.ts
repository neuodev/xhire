import { route } from "@xhire/common";
import { type VaultEnv, type VaultPull, VaultPullSchema } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * Pulls the named settings of one environment, for one workspace, from our vault (web's GET
 * /vault), with a token made in /admin/vault for that environment, alone or with others:
 *
 *   await pull({ url: "https://xhire.net", token: "xv_3fA9…", env: "local", workspace: "agents",
 *     names: ["LIVEKIT_URL", "NOT_THERE"] })
 *   → { env: "local", workspace: "agents", values: { LIVEKIT_URL: "ws://livekit:7880" },
 *       kinds: { LIVEKIT_URL: "variable" } }
 *
 * Each name gets the setting for the workspace, else the one for every workspace; with no
 * workspace (null), only the latter. Only what is asked for comes back, each with its kind
 * (secret or variable), and only that is logged as pulled, each setting under the token, with the
 * environment, the workspace and this machine's IP.
 */

/** How long the vault has to answer, in milliseconds, before ./start.sh goes on without it. */
export const PULL_TIMEOUT_MS = 10_000;

/** What the vault answers a request it refuses. */
const RefusalSchema = z.object({ error: z.string() });

/**
 * The environment's named settings for the workspace, with their kinds; throws when the vault is
 * unreachable or refuses (an unknown or revoked token, or one that does not pull the environment).
 */
export async function pull({
	url,
	token,
	env,
	workspace,
	names,
}: {
	url: string;
	token: string;
	env: VaultEnv;
	workspace: string | null;
	names: readonly string[];
}): Promise<VaultPull> {
	/**
	 * The address asking for them:
	 *   env "local", workspace "agents", names ["LIVEKIT_URL", "APP_URL"]
	 *   → /vault?env=local&workspace=agents&names=LIVEKIT_URL%2CAPP_URL
	 */
	const address = new URL(route("vault"), url);
	address.searchParams.set("env", env);
	if (workspace !== null) address.searchParams.set("workspace", workspace);
	address.searchParams.set("names", names.join(","));

	const response = await fetch(address, {
		headers: { Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(PULL_TIMEOUT_MS),
	});
	const body: unknown = await response.json();
	if (!response.ok)
		throw new Error(`The vault at ${url} answered ${response.status}: ${reasonOf(body)}`);
	return VaultPullSchema.parse(body);
}

/** Why the vault refused, as it said; its whole answer when it did not say. */
function reasonOf(body: unknown): string {
	const refusal = RefusalSchema.safeParse(body);
	if (refusal.success) return refusal.data.error;
	return JSON.stringify(body);
}
