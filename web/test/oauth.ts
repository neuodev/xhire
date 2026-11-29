import { OAuthClientIdSchema } from "@xhire/common";
import { vi } from "vitest";

/** Helpers the OAuth tests share: us, ChatGPT as an app, and its server's answers faked. */

/** Us, as the metadata names us. */
export const ORIGIN = "https://xhire.net";

/** ChatGPT, as its Client ID Metadata Document's address names it. */
export const CHATGPT = OAuthClientIdSchema.parse("https://chatgpt.com/oauth/client.json");

/** Where ChatGPT sends the user back. */
export const CHATGPT_REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";

/** ChatGPT's document, as it serves it, with a field we don't read. */
export const CHATGPT_DOCUMENT = {
	client_id: CHATGPT,
	client_name: "ChatGPT",
	redirect_uris: [CHATGPT_REDIRECT],
	token_endpoint_auth_method: "none",
};

/** What the app's server answers: its body, status and headers. */
type Served = {
	/** ChatGPT's document unless told. */
	body?: string;
	/** 200 unless told. */
	status?: number;
	headers?: Record<string, string>;
};

/**
 * The app's server answers the next requests as told; the mock, to read what was asked. Only fetch
 * is faked: our code runs as it is.
 *   serveDocument()                              → ChatGPT's document, 200
 *   serveDocument({ body: "", status: 404 })     → a 404 with no body
 */
export function serveDocument({
	body = JSON.stringify(CHATGPT_DOCUMENT),
	status = 200,
	headers,
}: Served = {}) {
	const fetch = vi.fn(
		async (_url: string, _init?: RequestInit) => new Response(body, { status, headers }),
	);
	vi.stubGlobal("fetch", fetch);
	return fetch;
}
