/**
 * The WAHA client: sends WhatsApp texts from the number linked to our WAHA server.
 * https://waha.devlike.pro/docs/how-to/send-messages
 */

/** The session our number is linked to; docker-compose.yml shows how to link it. */
const SESSION = "default";

/** WhatsApp's suffix for a person's chat id, e.g. `12025550123@c.us`. */
const PERSON_CHAT = "@c.us";

/** A WhatsApp text ready to send. */
export type WhatsAppText = {
	/** The recipient's number: country code and number, digits only, e.g. `12025550123`. */
	to: string;
	/** The message. */
	text: string;
};

/**
 * WAHA's answer with a status outside 2xx:
 *   401, {"message":"Unauthorized"} → "WAHA answered HTTP 401"
 */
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
 * Sends WhatsApp texts through our WAHA server. It has no idempotency key, so a retry can send
 * a text twice.
 *
 * @example
 * await new Waha({ url: "http://localhost:3100", key }).send({ to: "12025550123", text });
 */
export class Waha {
	/** `url` has no trailing slash; `key` is WAHA's API key. */
	constructor(private readonly connection: { url: string; key: string }) {}

	/**
	 * Sends the text to the person's chat; throws a WahaError for a status outside 2xx:
	 *   { to: "12025550123", text } → POST {url}/api/sendText, chatId "12025550123@c.us"
	 */
	async send(message: WhatsAppText, { signal }: { signal?: AbortSignal } = {}): Promise<void> {
		const response = await fetch(`${this.connection.url}/api/sendText`, {
			method: "POST",
			headers: { "x-api-key": this.connection.key, "content-type": "application/json" },
			body: JSON.stringify({
				session: SESSION,
				chatId: `${message.to}${PERSON_CHAT}`,
				text: message.text,
			}),
			signal,
		});
		if (response.ok) return;
		throw new WahaError({ status: response.status, body: await response.text() });
	}
}
