import { ORIGIN } from "@test/oauth";
import { describe, expect, it } from "vitest";

import { answerMetadata } from "@/oauth/metadata";

/** The documents an MCP client reads to sign in (src/oauth/metadata.ts). */

/** The document at the path, as a client asks for it. */
async function readDocument(path: string): Promise<unknown> {
	const answer = answerMetadata({ request: new Request(`${ORIGIN}${path}`), origin: ORIGIN });
	expect(answer.status).toBe(200);
	return answer.json();
}

describe("answerMetadata", () => {
	it("names /mcp as the resource, and us as its authorization server", async () => {
		expect(await readDocument("/.well-known/oauth-protected-resource/mcp")).toMatchObject({
			resource: `${ORIGIN}/mcp`,
			authorization_servers: [ORIGIN],
		});
	});

	it("names our endpoints, and how an app signs in to them", async () => {
		expect(await readDocument("/.well-known/oauth-authorization-server")).toEqual({
			issuer: ORIGIN,
			authorization_endpoint: `${ORIGIN}/oauth/authorize`,
			token_endpoint: `${ORIGIN}/oauth/token`,
			response_types_supported: ["code"],
			grant_types_supported: ["authorization_code", "refresh_token"],
			code_challenge_methods_supported: ["S256"],
			token_endpoint_auth_methods_supported: ["none"],
			client_id_metadata_document_supported: true,
			authorization_response_iss_parameter_supported: true,
		});
	});

	it("throws for any other path", () => {
		const request = new Request(`${ORIGIN}/.well-known/other`);
		expect(() => answerMetadata({ request, origin: ORIGIN })).toThrow();
	});
});
