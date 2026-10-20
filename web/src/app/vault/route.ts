import {
	models,
	TOKEN_PREFIX,
	VaultPullNamesSchema,
	VaultWorkspaceNameSchema,
} from "@xhire/db/worker";

import { readVaultKey } from "@/vault/key";
import { originOf } from "@/vault/origin";

/**
 * GET /vault?workspace=…&names=…: the named settings in a token's environment, for one workspace,
 * secrets included, as ./start.sh pulls each env file's (pnpm scripts vault): its folder's
 * workspace, and the names it declares. The token, made in /admin/vault, comes as a bearer; the
 * names, comma-separated; the workspace may be left out, for the settings for every workspace only.
 *
 *   curl -H "Authorization: Bearer xv_3fA9…" \
 *     "https://xhire.net/vault?workspace=agents&names=LIVEKIT_URL,APP_URL"
 *   → 200 { "env": "local", "workspace": "agents", "values": { "LIVEKIT_URL": "ws://…", … } }
 *
 * Each name gets the setting for the workspace, else the one for every workspace; one with
 * neither is left out. Each setting pulled is logged under the token, with the workspace and the
 * request's IP, country, user agent and ray id. No names, or a malformed name or workspace, is a
 * 400, before the vault is touched; no token, or an unknown or revoked one, a 401, logged as a
 * denial. Nothing here is cached anywhere: every response is no-store.
 */
export async function GET(request: Request): Promise<Response> {
	const key = await readVaultKey();
	if (key === null) return answer({ error: "The vault has no VAULT_KEY" }, UNAVAILABLE);
	const url = new URL(request.url);
	const names = VaultPullNamesSchema.safeParse(namesOf(url));
	const workspace = VaultWorkspaceNameSchema.nullable().safeParse(
		url.searchParams.get("workspace"),
	);
	if (!names.success || !workspace.success)
		return answer(
			{
				error:
					"Ask for the settings by name, for a workspace or none: ?workspace=web&names=APP_URL,…",
			},
			BAD_REQUEST,
		);
	const pulled = await models.vault.pull({
		token: bearerOf(request.headers),
		workspace: workspace.data,
		names: names.data,
		key,
		origin: originOf(request.headers),
	});
	if (pulled === null) return answer({ error: "Unknown or revoked token" }, UNAUTHORIZED);
	return answer(pulled, OK);
}

const OK = 200;
const BAD_REQUEST = 400;
const UNAUTHORIZED = 401;
const UNAVAILABLE = 503;

/** The body as JSON, with the status, never cached. */
function answer(body: unknown, status: number): Response {
	return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * The names the query asks for, each once, in order:
 *   ?names=APP_URL,CLERK_SECRET_KEY,APP_URL → ["APP_URL", "CLERK_SECRET_KEY"]
 *   ?names=, none                           → []
 */
function namesOf(url: URL): string[] {
	const listed = url.searchParams.get("names");
	if (listed === null) return [];
	return [...new Set(listed.split(",").filter((name) => name !== ""))];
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
