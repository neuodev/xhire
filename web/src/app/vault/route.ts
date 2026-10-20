import { models, TOKEN_PREFIX } from "@xhire/db/worker";

import { readVaultKey } from "@/vault/key";
import { originOf } from "@/vault/origin";

/**
 * GET /vault: every setting in a token's environment, secrets included, as ./start.sh pulls the
 * local ones (pnpm scripts vault). The token, made in /admin/vault, comes as a bearer:
 *
 *   curl -H "Authorization: Bearer xv_3fA9…" https://xhire.net/vault
 *   → 200 { "env": "local", "values": { "APP_URL": "http://localhost:3000", … } }
 *
 * Each setting pulled is logged under the token, with the request's IP, country, user agent and
 * ray id. A request with no token, or an unknown or revoked one, gets a 401, logged as a denial.
 * Nothing here is cached anywhere: every response is no-store.
 */
export async function GET(request: Request): Promise<Response> {
	const key = await readVaultKey();
	if (key === null) return answer({ error: "The vault has no VAULT_KEY" }, UNAVAILABLE);
	const pulled = await models.vault.pull({
		token: bearerOf(request.headers),
		key,
		origin: originOf(request.headers),
	});
	if (pulled === null) return answer({ error: "Unknown or revoked token" }, UNAUTHORIZED);
	return answer(pulled, OK);
}

const OK = 200;
const UNAUTHORIZED = 401;
const UNAVAILABLE = 503;

/** The body as JSON, with the status, never cached. */
function answer(body: unknown, status: number): Response {
	return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * The token in the Authorization header; empty when there is none, or it is not one of ours, so
 * the attempt is still pulled, denied and logged.
 *   "Bearer xv_3fA9…" → "xv_3fA9…";  "Basic …", none → ""
 */
function bearerOf(headers: Headers): string {
	const token = headers
		.get("authorization")
		?.match(/^Bearer\s+(\S+)$/u)
		?.at(1);
	if (token === undefined || !token.startsWith(TOKEN_PREFIX)) return "";
	return token;
}
