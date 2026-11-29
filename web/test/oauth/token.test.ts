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

/** How an app names the form it posts. */
const FORM_TYPE = "application/x-www-form-urlencoded";

/** The form, posted as one unless told, read for us. */
function read(form: Record<string, string>, type: string | null = FORM_TYPE) {
	return readTokenRequest({ body: new URLSearchParams(form).toString(), type, origin: ORIGIN });
}

describe("readTokenRequest", () => {
	it("reads an exchange of a code", () => {
		expect(read(EXCHANGE)).toEqual({ status: "read", request: EXCHANGE });
	});

	it("reads a form whose type has a charset, in any case", () => {
		expect(read(EXCHANGE, "Application/X-WWW-Form-Urlencoded; charset=UTF-8")).toMatchObject({
			status: "read",
		});
	});

	it.each([
		["JSON", "application/json"],
		["a multipart form", "multipart/form-data; boundary=x"],
		["no type", null],
	])("refuses a body sent as %s", (_, type) => {
		expect(read(EXCHANGE, type)).toEqual({
			status: "refused",
			refusal: {
				error: "invalid_request",
				description: "Send the form as application/x-www-form-urlencoded.",
			},
		});
	});

	it("refuses a parameter sent twice", () => {
		const body = `${new URLSearchParams(REFRESH)}&client_id=${encodeURIComponent(CHATGPT)}`;
		expect(readTokenRequest({ body, type: FORM_TYPE, origin: ORIGIN })).toEqual({
			status: "refused",
			refusal: { error: "invalid_request", description: "Send each parameter once." },
		});
	});

	it.each([
		["43 characters", "a".repeat(43)],
		["128 characters", "a".repeat(128)],
		["each unreserved character", `AZaz09-._~${"a".repeat(33)}`],
	])("takes a code verifier of %s", (_, verifier) => {
		expect(read({ ...EXCHANGE, code_verifier: verifier })).toMatchObject({ status: "read" });
	});

	it.each([
		["42 characters", "a".repeat(42)],
		["129 characters", "a".repeat(129)],
		["a reserved character", `${"a".repeat(42)}+`],
	])("refuses a code verifier of %s", (_, verifier) => {
		expect(read({ ...EXCHANGE, code_verifier: verifier })).toMatchObject({
			status: "refused",
			refusal: { error: "invalid_request" },
		});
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
