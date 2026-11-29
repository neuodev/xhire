import { CHATGPT, CHATGPT_REDIRECT, ORIGIN, serveDocument, unlimited } from "@test/oauth";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildCallbackUrl, checkAuthorization } from "@/oauth/authorize";

/** The consent page's requests, checked before the user is asked (src/oauth/authorize.ts). */

/** RFC 7636's example S256 code challenge. */
const CODE_CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

/** ChatGPT's request, as Next hands the page its query. */
const QUERY = {
	response_type: "code",
	client_id: CHATGPT,
	redirect_uri: CHATGPT_REDIRECT,
	code_challenge: CODE_CHALLENGE,
	code_challenge_method: "S256",
	state: "af0i",
	resource: `${ORIGIN}/mcp`,
	scope: "mcp",
};

/** Where ChatGPT's request goes back to when refused, with the error, its state and our issuer. */
function refusedWith(error: string): string {
	return `${CHATGPT_REDIRECT}?error=${error}&state=af0i&iss=https%3A%2F%2Fxhire.net`;
}

afterEach(() => {
	vi.unstubAllGlobals();
});

/** The query checked for us, at ORIGIN, the limit on reading documents never reached unless told. */
function check(query: unknown, allowFetch = unlimited) {
	return checkAuthorization({ query, origin: ORIGIN, allowFetch });
}

describe("checkAuthorization", () => {
	it("gives the request to ask the user about", async () => {
		serveDocument();

		expect(await check(QUERY)).toEqual({
			status: "valid",
			request: {
				client: expect.objectContaining({ id: CHATGPT, name: "ChatGPT" }),
				callback: { redirectUri: CHATGPT_REDIRECT, state: "af0i", issuer: ORIGIN },
				codeChallenge: CODE_CHALLENGE,
			},
		});
	});

	it("takes a request with no state and no resource", async () => {
		serveDocument();
		const query = { ...QUERY, state: undefined, resource: undefined };

		expect(await check(query)).toMatchObject({
			status: "valid",
			request: { callback: { state: null } },
		});
	});

	it.each([
		["no client_id", { client_id: undefined }],
		["an http client_id", { client_id: "http://chatgpt.com/oauth/client.json" }],
		["client_id twice", { client_id: [CHATGPT, CHATGPT] }],
		["a redirect the app does not list", { redirect_uri: "https://evil.com/callback" }],
		["a script as the redirect", { redirect_uri: "javascript:alert(1)//" }],
		[
			"a data address as the redirect",
			{ redirect_uri: "data:text/html,<script>alert(1)</script>" },
		],
		["an http redirect off the machine", { redirect_uri: "http://evil.com/callback" }],
		["a client_id on our own origin", { client_id: `${ORIGIN}/oauth/client.json` }],
	])("shows an unknown app for %s", async (_, change) => {
		serveDocument();
		expect(await check({ ...QUERY, ...change })).toEqual({ status: "unknown-app" });
	});

	it("shows an unknown app when its document can't be read", async () => {
		serveDocument({ body: "", status: 404 });
		expect(await check(QUERY)).toEqual({ status: "unknown-app" });
	});

	it("shows an unknown app, its document unread, over the limit", async () => {
		const fetch = serveDocument();

		expect(await check(QUERY, async () => false)).toEqual({ status: "unknown-app" });
		expect(fetch).not.toHaveBeenCalled();
	});

	it.each([
		["another response type", { response_type: "token" }, "invalid_request"],
		["no code challenge", { code_challenge: undefined }, "invalid_request"],
		["a plain code challenge", { code_challenge_method: "plain" }, "invalid_request"],
		["another resource", { resource: "https://other.com/mcp" }, "invalid_target"],
	])("refuses %s back to the app", async (_, change, error) => {
		serveDocument();
		expect(await check({ ...QUERY, ...change })).toEqual({
			status: "refused",
			redirect: refusedWith(error),
		});
	});
});

describe("buildCallbackUrl", () => {
	const callback = { redirectUri: CHATGPT_REDIRECT, state: "af0i", issuer: ORIGIN };

	it("sends the code back with the state and our issuer", () => {
		expect(buildCallbackUrl({ callback, code: "xc_Lr7W" })).toBe(
			`${CHATGPT_REDIRECT}?code=xc_Lr7W&state=af0i&iss=https%3A%2F%2Fxhire.net`,
		);
	});

	it("keeps the redirect's own query, and sends no state when the app sent none", () => {
		const redirectUri = "http://localhost:3118/callback?session=1";
		expect(
			buildCallbackUrl({
				callback: { ...callback, redirectUri, state: null },
				error: "access_denied",
			}),
		).toBe(
			"http://localhost:3118/callback?session=1&error=access_denied&iss=https%3A%2F%2Fxhire.net",
		);
	});
});
