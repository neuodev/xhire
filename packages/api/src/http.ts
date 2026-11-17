import { safe } from "@xhire/common";

/**
 * Requests to the services this package talks to over plain `fetch`: one call that answers the
 * body, or throws an HttpError for a status outside 2xx.
 */

/**
 * A service's answer with a status outside 2xx; the caller decides on a retry from its status:
 *   LeetCode, 429, "Too Many Requests" → "LeetCode answered HTTP 429: Too Many Requests"
 */
export class HttpError extends Error {
	override readonly name = "HttpError";
	/** e.g. `LeetCode`. */
	readonly service: string;
	/** The HTTP status, e.g. 429 when we ask too fast. */
	readonly status: number;
	/** The service's response body, e.g. its error JSON. */
	readonly detail: string;

	constructor({ service, status, detail }: { service: string; status: number; detail: string }) {
		super(`${service} answered HTTP ${status}: ${detail}`);
		this.service = service;
		this.status = status;
		this.detail = detail;
	}
}

/** A request to a service, e.g. `{ service: "LeetCode", url, init: { method: "POST" } }`. */
type Request = { service: string; url: string; init: RequestInit };

/** The response's body as text; fails when it breaks off mid-read. */
function readBody(service: string, response: Response): Promise<string> {
	return safe(response.text()).unwrap(
		`${service}'s HTTP ${response.status} answer broke off mid-read`,
	);
}

/** The service's response; throws an HttpError, with its body, for a status outside 2xx. */
async function fetchResponse(request: Request): Promise<Response> {
	const response = await safe(fetch(request.url, request.init)).unwrap(
		`${request.service} did not answer`,
	);
	if (response.ok) return response;

	const detail = await readBody(request.service, response);
	throw new HttpError({ service: request.service, status: response.status, detail });
}

/**
 * Sends a request to its service and returns the status and body. Throws an HttpError for a
 * status outside 2xx; any other failure throws the step that failed, the original as its cause:
 * no answer (the network, or an aborted signal), or a body that broke off mid-read.
 *   send({ service: "LeetCode", url, init }) → { status: 200, body: "{\"data\":…}" }
 */
export async function send(request: Request): Promise<{ status: number; body: string }> {
	const response = await fetchResponse(request);
	return { status: response.status, body: await readBody(request.service, response) };
}
