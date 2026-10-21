import { safePromise } from "@xhire/common";

/** A request a service refused; the caller decides on a retry from its status. */
export class RequestRejected extends Error {
	override readonly name = "RequestRejected";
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

/** The answer's body, as `read` takes it from the response. Fails if it breaks off mid-read. */
function body<T>(service: string, response: Response, read: (response: Response) => Promise<T>) {
	return safePromise(read(response)).unwrap(
		`${service}'s HTTP ${response.status} answer broke off mid-read`,
	);
}

/** The service's answer; throws `RequestRejected` with its body when the service refuses. */
async function answer({ service, url, init }: Request): Promise<Response> {
	const response = await safePromise(fetch(url, init)).unwrap(`${service} did not answer`);
	if (response.ok) return response;
	const detail = await body(service, response, (rejected) => rejected.text());
	throw new RequestRejected({ service, status: response.status, detail });
}

/**
 * Sends a request to `service` and returns its status and body. Throws `RequestRejected` when
 * the service refuses it; any other failure throws the step that failed, the original as its
 * cause: no answer (the network, or an aborted signal), or a body that broke off mid-read.
 */
export async function send(request: Request): Promise<{ status: number; body: string }> {
	const response = await answer(request);
	return { status: response.status, body: await body(request.service, response, (r) => r.text()) };
}
