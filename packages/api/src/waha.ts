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
 * A client for the WAHA server at `url`, e.g. `http://localhost:3100`, with no trailing slash.
 * WAHA has no idempotency key, so retrying after a timeout can send a text twice.
 *
 * @example
 * const waha = createWaha({ url, apiKey });
 * await waha.send({ to: "12025550123", text: "Your interview is tomorrow at 10" });
 */
export function createWaha({ url, apiKey }: { url: string; apiKey: string }) {
	return {
		/** Sends the text; `signal` aborts it. Throws `WahaError` when WAHA rejects it. */
		async send({ to, text }: WhatsAppText, { signal }: { signal?: AbortSignal } = {}) {
			const response = await fetch(`${url}/api/sendText`, {
				method: "POST",
				headers: { "x-api-key": apiKey, "content-type": "application/json" },
				body: JSON.stringify({ session: SESSION, chatId: `${to}${PERSON_CHAT}`, text }),
				signal,
			});
			if (response.ok) return;
			throw new WahaError({ status: response.status, body: await response.text() });
		},
	};
}
