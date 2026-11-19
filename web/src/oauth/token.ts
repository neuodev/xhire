import { ACCESS_TOKEN_LIFETIME_MS, OAuthClientIdSchema, route } from "@xhire/common";
import type { ConnectionTokens } from "@xhire/db/schemas";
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

/** The grants we take. */
const GrantTypeSchema = z.enum(["authorization_code", "refresh_token"]);

/** The resource the tokens are for, when the app names it (RFC 8707). */
const ResourceSchema = z.url().optional();

/** Each grant's form; parameters we don't use, such as scope, are left out. */
const TokenRequestSchema = z.discriminatedUnion("grant_type", [
	z.object({
		grant_type: z.literal(GrantTypeSchema.enum.authorization_code),
		code: z.string(),
		redirect_uri: z.string(),
		client_id: OAuthClientIdSchema,
		code_verifier: z.string(),
		resource: ResourceSchema,
	}),
	z.object({
		grant_type: z.literal(GrantTypeSchema.enum.refresh_token),
		refresh_token: z.string(),
		client_id: OAuthClientIdSchema,
		resource: ResourceSchema,
	}),
]);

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

/** The form as a request, or why it is refused, for us at `origin`. */
export function readTokenRequest({ body, origin }: { body: string; origin: string }): TokenRead {
	const form = Object.fromEntries(new URLSearchParams(body));
	const grantType = GrantTypeSchema.safeParse(form.grant_type);
	if (!grantType.success)
		return refuse("unsupported_grant_type", `Use ${GrantTypeSchema.options.join(" or ")}.`);
	const parsed = TokenRequestSchema.safeParse(form);
	if (!parsed.success) return refuse("invalid_request", z.prettifyError(parsed.error));
	if (!isForMcp({ resource: parsed.data.resource, origin }))
		return refuse("invalid_target", `Ask for ${route("mcp", {}, { origin })} as the resource.`);
	return { status: "read", request: parsed.data };
}

/** A refusal, as readTokenRequest gives one. */
function refuse(error: TokenRefusal["error"], description: string): TokenRead {
	return { status: "refused", refusal: { error, description } };
}

/** The tokens, as the app takes them. */
export function answerTokens(tokens: ConnectionTokens): Response {
	return answer(
		{
			access_token: tokens.access,
			token_type: "Bearer",
			expires_in: ACCESS_TOKEN_LIFETIME_MS / 1000,
			refresh_token: tokens.refresh,
		},
		OK,
	);
}

/** The refusal, as OAuth's error answer. */
export function answerRefusal(refusal: TokenRefusal): Response {
	return answer({ error: refusal.error, error_description: refusal.description }, BAD_REQUEST);
}

const OK = 200;
const BAD_REQUEST = 400;

/** The body as JSON, with the status, never cached. */
function answer(body: object, status: number): Response {
	return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}
