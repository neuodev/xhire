/**
 * The WAHA client: sends WhatsApp texts from the number linked to our WAHA server.
 * https://waha.devlike.pro/docs/how-to/send-messages
 */

/** The session our number is linked to; docker-compose.yml shows how to link it. */
const SESSION = "default";

/** WhatsApp's suffix for a person's chat id, e.g. `12025550123@c.us`. */
const PERSON_CHAT = "@c.us";

/**
 * Where our WAHA server is, with no trailing slash, and the key it takes, e.g.
 * `{ url: "http://localhost:3100", apiKey: "waha_…" }`.
 */
export type WahaConnection = { url: string; apiKey: string };

/** A WhatsApp text ready to send. */
export type WhatsAppText = {
	/** The recipient's number: country code and number, digits only, e.g. `12025550123`. */
	to: string;
	/** The message. */
	text: string;
};

/** A request WAHA rejected. */
export class WahaError extends Error {
	override readonly name = "WahaError";
	/** The HTTP status, e.g. 401 for a wrong key or 422 when no number is linked. */
	readonly status: number;
	/** The raw body, e.g. `{"error":"Session \"default\" does not exist"}`. */
	readonly body: string;

	constructor({ status, body }: { status: number; body: string }) {
		super(`WAHA answered HTTP ${status}`);
		this.status = status;
		this.body = body;
	}
}

/**
 * A client for our WAHA server, given where it is and its key once, for every request.
 * WAHA has no idempotency key, so retrying after a timeout can send a text twice.
 *
 * @example
 * const waha = new Waha({ url: "http://localhost:3100", apiKey });
 * await waha.send({ to: "12025550123", text: "Your interview is tomorrow at 10" });
 */
export class Waha {
	constructor(private readonly connection: WahaConnection) {}

	/** Sends the text; `signal` aborts it. Throws `WahaError` when WAHA rejects it. */
	async send({ to, text }: WhatsAppText, { signal }: { signal?: AbortSignal } = {}) {
		const chatId = `${to}${PERSON_CHAT}`;
		await this.post("sendText", { session: SESSION, chatId, text }, signal);
	}

	/**
	 * Posts the JSON body to `/api/<path>` with our key, e.g. `sendText` to
	 * `http://localhost:3100/api/sendText`. Throws `WahaError` when WAHA rejects it.
	 */
	private async post(path: string, body: object, signal: AbortSignal | undefined) {
		const { url, apiKey } = this.connection;
		const response = await fetch(`${url}/api/${path}`, {
			method: "POST",
			headers: { "x-api-key": apiKey, "content-type": "application/json" },
			body: JSON.stringify(body),
			signal,
		});
		if (response.ok) return;
		throw new WahaError({ status: response.status, body: await response.text() });
	}
}
