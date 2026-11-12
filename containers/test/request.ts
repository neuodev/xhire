/** Requests to the Worker's public route, as our agent and Temporal's Worker Controller send them. */

/** The Worker's public origin (wrangler.jsonc, routes). */
const ORIGIN = "https://containers.xhire.net";

/**
 * A request to the Worker: POST by default, `token` as its bearer when given, and `body` as sent,
 * raw, so a test can send JSON that does not parse:
 *   { path: "/egress", token: "egress-token", body: '{"room":"9c1e…"}' }
 *     → POST https://containers.xhire.net/egress, Authorization: Bearer egress-token
 */
export function buildRequest({
	path,
	method = "POST",
	token,
	authorization,
	body,
}: {
	path: string;
	method?: string;
	token?: string;
	/** The whole Authorization header, for one that is not a bearer token: "Basic …". */
	authorization?: string;
	body?: string;
}): Request {
	const headers = new Headers();
	if (token !== undefined) headers.set("Authorization", `Bearer ${token}`);
	if (authorization !== undefined) headers.set("Authorization", authorization);
	return new Request(`${ORIGIN}${path}`, { method, headers, body });
}
