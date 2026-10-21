import { safe } from "@xhire/common";
import { z } from "zod";

import { send } from "@/http";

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
const ResponseSchema = z.object({
	result: z.object({ message_id: z.string() }),
});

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

/**
 * Sends our email through Cloudflare, from the account that holds xhire.net.
 *
 * @example
 * const id = await new CloudflareEmail({ accountId, token }).send({ to, subject, html, text });
 */
export class CloudflareEmail {
	/** `accountId` is CLOUDFLARE_ACCOUNT_ID's value; `token` is an API token on that account. */
	constructor(private readonly auth: { accountId: string; token: string }) {}

	/**
	 * Sends the email and returns its id. Fails as `send` in http.ts does, or when Cloudflare
	 * accepts but answers without an id (e.g. an HTML page from a proxy).
	 */
	async send(
		{ to, subject, html, text, replyTo }: Email,
		{ signal }: { signal?: AbortSignal } = {},
	) {
		const { status, body } = await send({
			service: "Cloudflare Email",
			url: endpoint(this.auth.accountId),
			init: {
				method: "POST",
				headers: {
					authorization: `Bearer ${this.auth.token}`,
					"content-type": "application/json",
				},
				body: JSON.stringify({ from: FROM, to, subject, html, text, reply_to: replyTo }),
				signal,
			},
		});

		return safe(() => ResponseSchema.parse(JSON.parse(body))).unwrap(
			`Cloudflare Email answered HTTP ${status} with no message id: ${body}`,
		).result.message_id;
	}
}
