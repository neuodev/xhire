import { OAuthClientIdSchema } from "@xhire/common";
import { vi } from "vitest";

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

/**
 * The app's server answers the next requests with `text`, ChatGPT's document unless told, at
 * `status`; the mock, to read what was asked. Only fetch is faked: our code runs as it is.
 */
export function serveDocument(text = JSON.stringify(CHATGPT_DOCUMENT), status = 200) {
	const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response(text, { status }));
	vi.stubGlobal("fetch", fetch);
	return fetch;
}
