import { CHATGPT, CHATGPT_REDIRECT, ORIGIN } from "@test/oauth";
import { describe, expect, it } from "vitest";

import { answerRefusal, answerTokens, readTokenRequest } from "@/oauth/token";

/** The token endpoint's forms read, and its answers (src/oauth/token.ts). */

/** ChatGPT's exchange of a code, as the form it posts. */
const EXCHANGE = {
	grant_type: "authorization_code",
	code: "xc_Lr7W",
	redirect_uri: CHATGPT_REDIRECT,
	client_id: CHATGPT,
	code_verifier: "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk",
	resource: `${ORIGIN}/mcp`,
};

/** ChatGPT's refresh, as the form it posts, with a scope we don't use. */
const REFRESH = {
	grant_type: "refresh_token",
	refresh_token: "xr_Q2h4",
	client_id: CHATGPT,
	scope: "mcp",
};

/** The form, read for us. */
function read(form: Record<string, string>) {
	return readTokenRequest({ body: new URLSearchParams(form).toString(), origin: ORIGIN });
}

describe("readTokenRequest", () => {
	it("reads an exchange of a code", () => {
		expect(read(EXCHANGE)).toEqual({ status: "read", request: EXCHANGE });
	});

	it("reads a refresh, leaving out what we don't use", () => {
		expect(read(REFRESH)).toEqual({
			status: "read",
			request: { grant_type: "refresh_token", refresh_token: "xr_Q2h4", client_id: CHATGPT },
		});
	});

	it.each([
		["another grant", { ...EXCHANGE, grant_type: "password" }],
		["no grant", { code: "xc_Lr7W" }],
	])("refuses %s as unsupported", (_, form) => {
		expect(read(form)).toEqual({
			status: "refused",
			refusal: {
				error: "unsupported_grant_type",
				description: "Use authorization_code or refresh_token.",
			},
		});
	});

	it.each([
		[
			"no code verifier",
			{
				grant_type: "authorization_code",
				code: "xc_Lr7W",
				redirect_uri: CHATGPT_REDIRECT,
				client_id: CHATGPT,
			},
		],
		["an http client_id", { ...REFRESH, client_id: "http://chatgpt.com/oauth/client.json" }],
	])("refuses %s as invalid", (_, form) => {
		expect(read(form)).toMatchObject({ status: "refused", refusal: { error: "invalid_request" } });
	});

	it("refuses tokens for another resource", () => {
		expect(read({ ...EXCHANGE, resource: "https://other.com/mcp" })).toEqual({
			status: "refused",
			refusal: {
				error: "invalid_target",
				description: "Ask for https://xhire.net/mcp as the resource.",
			},
		});
	});
});

describe("answerTokens", () => {
	it("gives both tokens and the access token's hour, never cached", async () => {
		const answer = answerTokens({ access: "xa_3fA9", refresh: "xr_Q2h4" });

		expect(answer.status).toBe(200);
		expect(answer.headers.get("cache-control")).toBe("no-store");
		expect(await answer.json()).toEqual({
			access_token: "xa_3fA9",
			token_type: "Bearer",
			expires_in: 3600,
			refresh_token: "xr_Q2h4",
		});
	});
});

describe("answerRefusal", () => {
	it("gives OAuth's error, never cached", async () => {
		const answer = answerRefusal({ error: "invalid_grant", description: "The code is used." });

		expect(answer.status).toBe(400);
		expect(answer.headers.get("cache-control")).toBe("no-store");
		expect(await answer.json()).toEqual({
			error: "invalid_grant",
			error_description: "The code is used.",
		});
	});
});
