import { z } from "zod";

/**
 * Cloudflare Email Service, over Cloudflare's REST API; the token needs Email Sending: Edit.
 * It keeps no idempotency keys, so a send retried after a timeout can arrive twice.
 */

/**
 * Cloudflare's endpoint for sending one email from the account, e.g. for account `abc123`:
 * `https://api.cloudflare.com/client/v4/accounts/abc123/email/sending/send`.
 */
function endpoint(accountId: string) {
	return `https://api.cloudflare.com/client/v4/accounts/${accountId}/email/sending/send`;
}

/** Our sender. It takes no replies, so an email that expects one sets `replyTo`. */
const FROM = { address: "noreply@xhire.net", name: "Xhire" };

/** Cloudflare's answer to a send; z.object, as it carries more than we read. */
const ResponseSchema = z.object({ result: z.object({ message_id: z.string() }) });

/** An email ready to send. */
export type Email = {
	/** The recipient's address. */
	to: string;
	/** The subject line. */
	subject: string;
	/** The HTML body. */
	html: string;
	/** The plain-text body, for clients that do not show HTML. */
	text: string;
	/** Where replies go, e.g. the recruiter's address. */
	replyTo?: string;
};

/** A send Cloudflare refused; the caller decides on a retry from its status. */
export class EmailRequestRejected extends Error {
	override readonly name = "EmailRequestRejected";
	/** The HTTP status, e.g. 400. */
	readonly status: number;
	/** Cloudflare's response body, e.g. its error JSON. */
	readonly detail: string;

	constructor({ status, detail }: { status: number; detail: string }) {
		super(`Cloudflare Email answered HTTP ${status}: ${detail}`);
		this.status = status;
		this.detail = detail;
	}
}

/**
 * Sends our email through Cloudflare, from the account that holds xhire.net.
 *
 * @example
 * const id = await new CloudflareEmail({ accountId, token }).send({ to, subject, html, text });
 */
export class CloudflareEmail {
	/** `accountId` is CLOUDFLARE_ACCOUNT_ID's value; `token` is an API token on that account. */
	constructor(private readonly auth: { accountId: string; token: string }) {}

	/** Sends the email and returns its id; throws `EmailRequestRejected` if Cloudflare refuses. */
	async send(
		{ to, subject, html, text, replyTo }: Email,
		{ signal }: { signal?: AbortSignal } = {},
	) {
		const response = await fetch(endpoint(this.auth.accountId), {
			method: "POST",
			headers: { authorization: `Bearer ${this.auth.token}`, "content-type": "application/json" },
			body: JSON.stringify({ from: FROM, to, subject, html, text, reply_to: replyTo }),
			signal,
		});
		const detail = await response.text();
		if (!response.ok) throw new EmailRequestRejected({ status: response.status, detail });
		return ResponseSchema.parse(JSON.parse(detail)).result.message_id;
	}
}
