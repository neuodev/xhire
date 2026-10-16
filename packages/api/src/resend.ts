/**
 * The Resend client: sends one rendered email per request.
 * https://resend.com/docs/api-reference/emails/send-email
 */

import { safe } from "@xhire/common";
import { z } from "zod";

/** Resend's endpoint for sending one email. */
const ENDPOINT = "https://api.resend.com/emails";

/** Our sender; its domain, xhire.net, is verified in Resend. */
const FROM = "xhire <hello@xhire.net>";

/** Statuses that mean the request itself is wrong, so sending it again changes nothing. */
const PERMANENT_STATUSES = new Set([400, 401, 403, 404, 405, 422]);

/** Errors on a 409 or 429 that waiting cannot fix, unlike `rate_limit_exceeded`. */
const PERMANENT_CODES = new Set<string | null>([
	"invalid_idempotent_request",
	"daily_quota_exceeded",
	"monthly_quota_exceeded",
]);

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
	/** Where replies go, when not to the sender. */
	replyTo?: string;
	/**
	 * Unique per email, e.g. `interview-invite/<candidateId>`. Resend sends a key once per 24
	 * hours, so a retry never sends twice.
	 */
	idempotencyKey: string;
};

/** Resend's answer to a send. */
const Sent = z.strictObject({ id: z.string() });

/** Resend's error answer, e.g. `{ statusCode: 401, name: "missing_api_key", message }`. */
const Rejection = z.strictObject({
	statusCode: z.number(),
	name: z.string(),
	message: z.string(),
});

/** A request Resend rejected. */
export class ResendError extends Error {
	override readonly name = "ResendError";
	/** The HTTP status, e.g. 422. */
	readonly status: number;
	/** Resend's error name, e.g. `rate_limit_exceeded`; null when the body is not its JSON. */
	readonly code: string | null;
	/** The raw body, e.g. Resend's error JSON or a proxy's HTML page. */
	readonly body: string;
	/** Whether the same request can succeed later, e.g. after `rate_limit_exceeded` or a 5xx. */
	readonly retryable: boolean;

	constructor({
		status,
		code,
		message,
		body,
	}: {
		status: number;
		code: string | null;
		message: string | null;
		body: string;
	}) {
		const detail = message === null ? "" : `: ${message}`;
		super(`Resend answered HTTP ${status}${detail}`);
		this.status = status;
		this.code = code;
		this.body = body;
		this.retryable = !PERMANENT_STATUSES.has(status) && !PERMANENT_CODES.has(code);
	}
}

/**
 * A Resend client sending from `FROM`.
 *
 * @example
 * const resend = createResend({ apiKey });
 * const id = await resend.send({ to, subject, html, text, idempotencyKey });
 */
export function createResend({ apiKey }: { apiKey: string }) {
	return {
		/**
		 * Sends the email and returns its Resend id; `signal` aborts it, e.g. at an activity's
		 * deadline. Throws `ResendError` when Resend rejects it.
		 */
		async send(
			{ to, subject, html, text, replyTo, idempotencyKey }: Email,
			{ signal }: { signal?: AbortSignal } = {},
		): Promise<string> {
			const response = await fetch(ENDPOINT, {
				method: "POST",
				headers: {
					authorization: `Bearer ${apiKey}`,
					"content-type": "application/json",
					"idempotency-key": idempotencyKey,
				},
				body: JSON.stringify({ from: FROM, to, subject, html, text, reply_to: replyTo }),
				signal,
			});
			if (!response.ok) throw await rejection(response);
			return Sent.parse(await response.json()).id;
		},
	};
}

/** Builds the error for a rejected response, from Resend's error JSON when the body is one. */
async function rejection(response: Response): Promise<ResendError> {
	const { status } = response;
	const body = await response.text();
	const parsed = safe(() => Rejection.parse(JSON.parse(body)));
	if (parsed.errored()) return new ResendError({ status, code: null, message: null, body });
	const { name, message } = parsed.unwrap();
	return new ResendError({ status, code: name, message, body });
}
