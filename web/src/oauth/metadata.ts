import { type AuthMetadataOptions, oauthMetadataResponse } from "@modelcontextprotocol/server";
import { route } from "@xhire/common";

/**
 * The two documents an MCP client reads to sign in (RFC 9728 and RFC 8414), served by the MCP SDK
 * from what is set here: /mcp is the resource, and we are its own authorization server. An app
 * identifies itself with a Client ID Metadata Document, needs no secret, and proves its codes with
 * PKCE (S256).
 *
 *   GET https://xhire.net/.well-known/oauth-protected-resource/mcp
 *   → { "resource": "https://xhire.net/mcp", "authorization_servers": ["https://xhire.net"], … }
 *   GET https://xhire.net/.well-known/oauth-authorization-server
 *   → { "issuer": "https://xhire.net", "token_endpoint": "https://xhire.net/oauth/token", … }
 */
export function describeAuthorization(origin: string): AuthMetadataOptions {
	return {
		oauthMetadata: {
			issuer: origin,
			authorization_endpoint: route("oauthAuthorize", {}, { origin }),
			token_endpoint: route("oauthToken", {}, { origin }),
			response_types_supported: ["code"],
			grant_types_supported: ["authorization_code", "refresh_token"],
			code_challenge_methods_supported: ["S256"],
			token_endpoint_auth_methods_supported: ["none"],
			client_id_metadata_document_supported: true,
			authorization_response_iss_parameter_supported: true,
		},
		resourceServerUrl: new URL(route("mcp", {}, { origin })),
	};
}

/** The document a request to either path asks for; throws for any other path. */
export function answerMetadata({
	request,
	origin,
}: {
	request: Request;
	origin: string;
}): Response {
	const answer = oauthMetadataResponse(request, describeAuthorization(origin));
	if (answer === undefined) throw new Error(`${request.url} is not an OAuth metadata path`);
	return answer;
}
