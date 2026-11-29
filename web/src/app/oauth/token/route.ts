import type { ConnectionTokens } from "@xhire/db/schemas";
import { models } from "@xhire/db/worker";

import { answerRefusal, answerTokens, readTokenRequest, type TokenRequest } from "@/oauth/token";
import { appOrigin } from "@/server/links";

/**
 * The token endpoint (oauth/token.ts): where an MCP client exchanges the code the consent page gave
 * it for tokens, and refreshes them before the hour is up.
 */
export async function POST(request: Request): Promise<Response> {
	const read = readTokenRequest({
		body: await request.text(),
		type: request.headers.get("content-type"),
		origin: appOrigin(),
	});
	if (read.status === "refused") return answerRefusal(read.refusal);
	const tokens = await grantTokens(read.request);
	if (tokens === null)
		return answerRefusal({
			error: "invalid_grant",
			description: "The code or refresh token is unknown, used, expired or another app's.",
		});
	return answerTokens(tokens);
}

/** The tokens the grant gets; null when its code or refresh token is refused. */
function grantTokens(request: TokenRequest): Promise<ConnectionTokens | null> {
	if (request.grant_type === "refresh_token")
		return models.connections.refresh({
			refreshToken: request.refresh_token,
			clientId: request.client_id,
		});
	return models.connections.exchangeCode({
		code: request.code,
		clientId: request.client_id,
		redirectUri: request.redirect_uri,
		codeVerifier: request.code_verifier,
	});
}
