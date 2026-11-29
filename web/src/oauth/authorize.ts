import { checkResourceAllowed } from "@modelcontextprotocol/server";
import { OAuthClientIdSchema, route } from "@xhire/common";
import { ConsentSchema } from "@xhire/db/schemas";
import { z } from "zod";

import { fetchClient, isListedRedirect, type OAuthClient, RedirectUriSchema } from "@/oauth/client";

/**
 * The consent page's request (/oauth/authorize), as an app sends it: OAuth 2.1's code flow, with
 * PKCE and RFC 8707's resource.
 *
 *   /oauth/authorize?response_type=code&client_id=https%3A%2F%2Fchatgpt.com%2Foauth%2Fclient.json
 *     &redirect_uri=…&code_challenge=E9Mel…&code_challenge_method=S256&state=af0i
 *     &resource=https%3A%2F%2Fxhire.net%2Fmcp
 *
 * It is checked in two steps, as OAuth asks. Until the app and its redirect are known, a problem
 * shows on the page, since sending the user to an unchecked address could send them anywhere;
 * after, a problem goes back to the app. Parameters we don't use, such as scope, are left out.
 */

/**
 * Who asks, where to send the user back, and the state to send back with them. The redirect is
 * checked as safe here as well as listed, so a request is never sent anywhere its app's document
 * could not list (isSafeRedirect).
 */
const AppQuerySchema = z.object({
	client_id: OAuthClientIdSchema,
	redirect_uri: RedirectUriSchema,
	state: z.string().nullable().default(null),
});

/** What the app asks for: a code it proves with S256, for /mcp when it names the resource. */
const GrantQuerySchema = z.object({
	response_type: z.literal("code"),
	code_challenge: ConsentSchema.shape.codeChallenge,
	code_challenge_method: z.literal("S256"),
	resource: z.url().optional(),
});

/** Where the user goes back to the app, and what to send back with them. */
export type Callback = {
	redirectUri: string;
	/** The app's own value, sent back as it came; null when it sent none. */
	state: string | null;
	/** Us, as the metadata names us (RFC 9207): "https://xhire.net". */
	issuer: string;
};

/**
 * Why a request goes back without a code: malformed, for a resource other than /mcp, or declined
 * by the user.
 */
type AuthorizationError = "invalid_request" | "invalid_target" | "access_denied";

/** A request to ask the user about. */
export type AuthorizationRequest = {
	client: OAuthClient;
	callback: Callback;
	codeChallenge: string;
};

/**
 * What checking a request came to: an app or redirect we can't trust, shown on the page; a request
 * refused back to the app; or one to ask the user about.
 */
export type AuthorizationCheck =
	| { status: "unknown-app" }
	| { status: "refused"; redirect: string }
	| { status: "valid"; request: AuthorizationRequest };

/**
 * Checks the page's query, as Next hands it, for us at `origin`, reading the app's document when
 * `allowFetch` lets it (fetchClient).
 */
export async function checkAuthorization({
	query,
	origin,
	allowFetch,
}: {
	query: unknown;
	origin: string;
	allowFetch(): Promise<boolean>;
}): Promise<AuthorizationCheck> {
	/**
	 * The app, and the address to send the user back to, which its document must list; until both
	 * check out, nothing is sent back to it.
	 */
	const app = AppQuerySchema.safeParse(query);
	if (!app.success) return { status: "unknown-app" };
	const client = await fetchClient({ id: app.data.client_id, origin, allowFetch });
	if (client === null || !isListedRedirect({ client, redirectUri: app.data.redirect_uri }))
		return { status: "unknown-app" };

	/** What it asks for, any problem with it going back to the app: a plain challenge → refused. */
	const callback = { redirectUri: app.data.redirect_uri, state: app.data.state, issuer: origin };
	const grant = GrantQuerySchema.safeParse(query);
	if (!grant.success) return refuse(callback, "invalid_request");
	if (!isForMcp({ resource: grant.data.resource, origin }))
		return refuse(callback, "invalid_target");
	return {
		status: "valid",
		request: { client, callback, codeChallenge: grant.data.code_challenge },
	};
}

/** A request refused back to the app, with the error. */
function refuse(callback: Callback, error: AuthorizationError): AuthorizationCheck {
	return { status: "refused", redirect: buildCallbackUrl({ callback, error }) };
}

/**
 * Whether a token for this resource is one /mcp takes: none named, or /mcp:
 *   undefined, "https://xhire.net/mcp" → true;  "https://other.com/mcp" → false
 */
export function isForMcp({
	resource,
	origin,
}: {
	resource: string | undefined;
	origin: string;
}): boolean {
	if (resource === undefined) return true;
	return checkResourceAllowed({
		requestedResource: resource,
		configuredResource: route("mcp", {}, { origin }),
	});
}

/**
 * The address that sends the user back to the app with a code, or an OAuth error, and the app's
 * state and our issuer:
 *   ({ redirectUri: "https://claude.ai/api/mcp/auth_callback", state: "af0i", issuer }, code)
 *   → "https://claude.ai/api/mcp/auth_callback?code=xc_Lr7W…&state=af0i&iss=https%3A%2F%2Fxhire.net"
 */
export function buildCallbackUrl({
	callback,
	...answer
}: { callback: Callback } & ({ code: string } | { error: AuthorizationError })): string {
	const url = new URL(callback.redirectUri);
	if ("code" in answer) url.searchParams.set("code", answer.code);
	if ("error" in answer) url.searchParams.set("error", answer.error);
	if (callback.state !== null) url.searchParams.set("state", callback.state);
	url.searchParams.set("iss", callback.issuer);
	return url.href;
}
