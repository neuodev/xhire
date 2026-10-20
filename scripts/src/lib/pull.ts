import { route } from "@xhire/common";
import { z } from "zod";

/**
 * Pulls an environment's settings from our vault (web's GET /vault), with a token made in
 * /admin/vault:
 *
 *   await pull({ url: "https://xhire.net", token: "xv_3fA9…" })
 *   → { env: "local", values: { APP_URL: "http://localhost:3000", … } }
 *
 * The vault logs the pull, each setting under the token, with this machine's IP.
 */

/** How long the vault has to answer, in milliseconds, before ./start.sh goes on without it. */
export const PULL_TIMEOUT_MS = 10_000;

/** What the vault answers: the token's environment, and its settings by name. */
export const PulledSchema = z.strictObject({
	env: z.string().min(1),
	values: z.record(z.string(), z.string()),
});

export type Pulled = z.infer<typeof PulledSchema>;

/** What the vault answers a request it refuses. */
const RefusalSchema = z.object({ error: z.string() });

/** The token's environment and settings; throws when the vault is unreachable or refuses it. */
export async function pull({ url, token }: { url: string; token: string }): Promise<Pulled> {
	const response = await fetch(new URL(route("vault"), url), {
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
