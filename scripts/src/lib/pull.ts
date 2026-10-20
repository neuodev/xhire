import { route } from "@xhire/common";
import { z } from "zod";

/**
 * Pulls the named settings of an environment, for one workspace, from our vault (web's GET
 * /vault), with a token made in /admin/vault:
 *
 *   await pull({ url: "https://xhire.net", token: "xv_3fA9…", workspace: "agents",
 *     names: ["LIVEKIT_URL", "NOT_THERE"] })
 *   → { env: "local", workspace: "agents", values: { LIVEKIT_URL: "ws://livekit:7880" } }
 *
 * Each name gets the setting for the workspace, else the one for every workspace; with no
 * workspace (null), only the latter. Only what is asked for comes back, and only that is logged as
 * pulled, each setting under the token, with the workspace and this machine's IP.
 */

/** How long the vault has to answer, in milliseconds, before ./start.sh goes on without it. */
export const PULL_TIMEOUT_MS = 10_000;

/** What the vault answers: the token's environment, the workspace, and the settings, by name. */
export const PulledSchema = z.strictObject({
	env: z.string().min(1),
	workspace: z.string().min(1).nullable(),
	values: z.record(z.string(), z.string()),
});

export type Pulled = z.infer<typeof PulledSchema>;

/** What the vault answers a request it refuses. */
const RefusalSchema = z.object({ error: z.string() });

/**
 * The token's environment and the named settings for the workspace; throws when the vault is
 * unreachable or refuses.
 */
export async function pull({
	url,
	token,
	workspace,
	names,
}: {
	url: string;
	token: string;
	workspace: string | null;
	names: readonly string[];
}): Promise<Pulled> {
	const address = new URL(route("vault"), url);
	if (workspace !== null) address.searchParams.set("workspace", workspace);
	address.searchParams.set("names", names.join(","));
	const response = await fetch(address, {
		headers: { Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(PULL_TIMEOUT_MS),
	});
	const body: unknown = await response.json();
	if (!response.ok)
		throw new Error(`The vault at ${url} answered ${response.status}: ${reasonOf(body)}`);
	return PulledSchema.parse(body);
}

/** Why the vault refused, as it said; its whole answer when it did not say. */
function reasonOf(body: unknown): string {
	const refusal = RefusalSchema.safeParse(body);
	if (refusal.success) return refusal.data.error;
	return JSON.stringify(body);
}
