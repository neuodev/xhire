import {
	models,
	TOKEN_PREFIX,
	VAULT_ENVS,
	VaultPullNamesSchema,
	VaultWorkspaceNameSchema,
} from "@xhire/db/worker";
import { z } from "zod";

import { readVaultKey } from "@/vault/key";
import { originOf } from "@/vault/origin";

/**
 * GET /vault?env=…&workspace=…&names=…: the named settings in one of a token's environments, for
 * one workspace, secrets included, each with its kind: how ./start.sh pulls each env file's local
 * settings (pnpm scripts vault), its folder's workspace and the names it declares, and how
 * `pnpm web release` pulls production's. The token, made in /admin/vault, comes as a bearer; the
 * names, comma-separated. The workspace may be left out, for the settings for every workspace
 * only; the environment too, when the token pulls only one.
 *
 *   curl -H "Authorization: Bearer xv_3fA9…" \
 *     "https://xhire.net/vault?env=local&workspace=agents&names=LIVEKIT_URL,APP_URL"
 *   → 200 { "env": "local", "workspace": "agents", "values": { "LIVEKIT_URL": "ws://…", … },
 *           "kinds": { "LIVEKIT_URL": "variable", … } }
 *
 * Each name gets the setting for the workspace, else the one for every workspace; one with
 * neither is left out. Each setting pulled is logged under the token, with the environment, the
 * workspace and the request's IP, country, user agent and ray id. No names, or a malformed name,
 * workspace or environment, is a 400, before the vault is touched, as is leaving the environment
 * out with a token for several; no token, an unknown or revoked one, or one that does not pull
 * the environment, a 401, logged as a denial. Nothing here is cached anywhere: every response is
 * no-store.
 */
export async function GET(request: Request): Promise<Response> {
	const key = await readVaultKey();
	if (key === null) return answer({ error: "The vault has no VAULT_KEY" }, UNAVAILABLE);

	/** What the query asks for, each part checked before the vault is touched. */
	const url = new URL(request.url);
	const names = VaultPullNamesSchema.safeParse(namesOf(url));
	const workspace = VaultWorkspaceNameSchema.nullable().safeParse(
		url.searchParams.get("workspace"),
	);
	const env = z.enum(VAULT_ENVS).nullable().safeParse(url.searchParams.get("env"));
	if (!names.success || !workspace.success || !env.success)
		return answer({ error: MALFORMED }, BAD_REQUEST);

	/** The settings the token may pull, logged; null when it may not, ambiguous with no env. */
	const pulled = await models.vault.pull({
		token: bearerOf(request.headers),
		env: env.data,
		workspace: workspace.data,
		names: names.data,
		key,
		origin: originOf(request.headers),
	});
	if (pulled === null) return answer({ error: REFUSED }, UNAUTHORIZED);
	if (pulled === "ambiguous") return answer({ error: AMBIGUOUS }, BAD_REQUEST);
	return answer(pulled, OK);
}

/** What a malformed query is told. */
const MALFORMED =
	"Ask for the settings by name, in an environment, for a workspace or none: ?env=local&workspace=web&names=APP_URL,…";

/** What a token that may not pull is told. */
const REFUSED = "Unknown or revoked token, or one that does not pull this environment";

/** What a token for several environments is told when the query names none. */
const AMBIGUOUS = `This token pulls several environments: name one, ?env=${VAULT_ENVS.join("|")}`;

/** HTTP's status for settings pulled. */
const OK = 200;
/** HTTP's status for a malformed query, or one naming no environment for a token of several. */
const BAD_REQUEST = 400;
/** HTTP's status for a token that may not pull. */
const UNAUTHORIZED = 401;
/** HTTP's status while the vault has no key to decrypt with. */
const UNAVAILABLE = 503;

/** The body as JSON, with the status, never cached. */
function answer(
	/** What the response says: the settings, or `{ error }`. */
	body: unknown,
	/** Its HTTP status: OK, BAD_REQUEST, UNAUTHORIZED or UNAVAILABLE. */
	status: number,
): Response {
	return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

/**
 * The names the query asks for, each once, in order:
 *   ?names=APP_URL,GITHUB_TOKEN,APP_URL → ["APP_URL", "GITHUB_TOKEN"]
 *   ?names=, none                       → []
 */
function namesOf(
	/** The request's address. */
	url: URL,
): string[] {
	const listed = url.searchParams.get("names");
	if (listed === null) return [];
	return [...new Set(listed.split(",").filter((name) => name !== ""))];
}

/**
 * The token in the Authorization header; empty when there is none, or it is not one of ours, so
 * the attempt is still pulled, denied and logged.
 *   "Bearer xv_3fA9…" → "xv_3fA9…";  "Basic …", none → ""
 */
function bearerOf(
	/** The request's headers. */
	headers: Headers,
): string {
	const token = headers
		.get("authorization")
		?.match(/^Bearer\s+(\S+)$/u)
		?.at(1);
	if (token === undefined || !token.startsWith(TOKEN_PREFIX)) return "";
	return token;
}
