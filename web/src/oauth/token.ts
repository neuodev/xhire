import { ACCESS_TOKEN_LIFETIME_MS, msOf, OAuthClientIdSchema, route } from "@xhire/common";
import type { ConnectionTokens } from "@xhire/db/schemas";
import { unique } from "remeda";
import { z } from "zod";

import { isForMcp } from "@/oauth/authorize";

/**
 * The token endpoint's requests and answers (/oauth/token, RFC 6749 §4.1.3 and §6): a form that
 * exchanges a code for tokens, or a refresh token for a fresh pair, answered as JSON never cached.
 *
 *   POST grant_type=authorization_code&code=xc_Lr7W…&redirect_uri=…&client_id=…&code_verifier=dBjf…
 *   → 200 { "access_token": "xa_3fA9…", "token_type": "Bearer", "expires_in": 3600,
 *           "refresh_token": "xr_Q2h4…" }
 *   POST grant_type=refresh_token&refresh_token=xr_Q2h4…&client_id=…  → 200, a fresh pair
 *   POST grant_type=password&…  → 400 { "error": "unsupported_grant_type", "error_description": … }
 */

/** The only body the endpoint takes (RFC 6749 §3.2), its media type as a Content-Type names it. */
const FORM_TYPE = "application/x-www-form-urlencoded";

/** The grants we take. */
const GrantTypeSchema = z.enum(["authorization_code", "refresh_token"]);

/** The resource the tokens are for, when the app names it (RFC 8707). */
const ResourceSchema = z.url().optional();

/**
 * A PKCE code verifier as RFC 7636 §4.1 makes one: 43 to 128 of its unreserved characters.
 *   "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk" → valid;  "short", 129 × "a", "a+b…" → invalid
 */
const CodeVerifierSchema = z.string().regex(/^[A-Za-z0-9\-._~]{43,128}$/u);

/** Each grant's form; parameters we don't use, such as scope, are left out. */
const TokenRequestSchema = z.discriminatedUnion("grant_type", [
	z.object({
		grant_type: z.literal(GrantTypeSchema.enum.authorization_code),
		code: z.string(),
		redirect_uri: z.string(),
		client_id: OAuthClientIdSchema,
		code_verifier: CodeVerifierSchema,
		resource: ResourceSchema,
	}),
	z.object({
		grant_type: z.literal(GrantTypeSchema.enum.refresh_token),
		refresh_token: z.string(),
		client_id: OAuthClientIdSchema,
		resource: ResourceSchema,
	}),
]);

/** A form read: an exchange of a code, or a refresh, each with only the fields we use. */
export type TokenRequest = z.infer<typeof TokenRequestSchema>;

/** Why a request gets no tokens: its OAuth error, and a sentence for the app's developer. */
export type TokenRefusal = {
	error: "invalid_request" | "unsupported_grant_type" | "invalid_target" | "invalid_grant";
	description: string;
};

/** What reading the form came to: a request, or why it is refused. */
type TokenRead =
	| { status: "read"; request: TokenRequest }
	| { status: "refused"; refusal: TokenRefusal };

/**
 * The form as a request, or why it is refused, for us at `origin`: sent as a form, each parameter
 * once (RFC 6749 §3.2), for a grant we take, whole, and for /mcp:
 *   Content-Type "application/json"           → invalid_request
 *   "grant_type=refresh_token&client_id=a&client_id=b" → invalid_request
 *   "grant_type=password"                     → unsupported_grant_type
 *   an exchange with a 10-character verifier  → invalid_request
 */
export function readTokenRequest({
	body,
	type,
	origin,
}: {
	body: string;
	/** The request's Content-Type: "application/x-www-form-urlencoded;charset=UTF-8"; null for none. */
	type: string | null;
	origin: string;
}): TokenRead {
	if (!isForm(type)) return refuse("invalid_request", `Send the form as ${FORM_TYPE}.`);
	const params = new URLSearchParams(body);
	const names = [...params.keys()];
	if (unique(names).length !== names.length)
		return refuse("invalid_request", "Send each parameter once.");

	/** The grant first, so one we don't take says so rather than what its form lacks. */
	const form = Object.fromEntries(params);
	const grantType = GrantTypeSchema.safeParse(form.grant_type);
	if (!grantType.success)
		return refuse("unsupported_grant_type", `Use ${GrantTypeSchema.options.join(" or ")}.`);
	const parsed = TokenRequestSchema.safeParse(form);
	if (!parsed.success) return refuse("invalid_request", z.prettifyError(parsed.error));
	if (!isForMcp({ resource: parsed.data.resource, origin }))
		return refuse("invalid_target", `Ask for ${route("mcp", {}, { origin })} as the resource.`);
	return { status: "read", request: parsed.data };
}

/**
 * Whether a Content-Type names a form, whatever its parameters or case:
 *   "application/x-www-form-urlencoded", "Application/X-WWW-Form-Urlencoded; charset=UTF-8" → true
 *   "application/json", "multipart/form-data; boundary=x", null → false
 */
function isForm(type: string | null): boolean {
	if (type === null) return false;
	const [media] = type.split(";");
	return media.trim().toLowerCase() === FORM_TYPE;
}

/** A refusal, as readTokenRequest gives one. */
function refuse(error: TokenRefusal["error"], description: string): TokenRead {
	return { status: "refused", refusal: { error, description } };
}

/** The tokens, as the app takes them, the access token's life in seconds: 3600 for its hour. */
export function answerTokens(tokens: ConnectionTokens): Response {
	return answer(
		{
			access_token: tokens.access,
			token_type: "Bearer",
			expires_in: ACCESS_TOKEN_LIFETIME_MS / msOf("1s"),
			refresh_token: tokens.refresh,
		},
		OK,
	);
}

/** The refusal, as OAuth's error answer. */
export function answerRefusal(refusal: TokenRefusal): Response {
	return answer({ error: refusal.error, error_description: refusal.description }, BAD_REQUEST);
}

/** The status of an answer with tokens. */
const OK = 200;

/** The status of a refusal (RFC 6749 §5.2). */
const BAD_REQUEST = 400;

/** The body as JSON, with the status, never cached. */
function answer(body: object, status: number): Response {
	return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
