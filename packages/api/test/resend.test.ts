import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { createResend, type Email } from "@/resend";

const ENDPOINT = "https://api.resend.com/emails";
const FROM = "xhire <hello@xhire.net>";
const API_KEY = "re_test";
const ID = "e_1";

const resend = createResend({ apiKey: API_KEY });

const email: Email = {
	to: "sara@example.com",
	subject: "Your interview",
	html: "<p>Hi Sara</p>",
	text: "Hi Sara",
	idempotencyKey: "interview-invite/c_123",
};

/** The JSON body Resend should get for `email`. */
function body({ to, subject, html, text, replyTo }: Email) {
	return JSON.stringify({ from: FROM, to, subject, html, text, reply_to: replyTo });
}

/** Answers fetch with this status and body, and returns the mock to inspect it. */
function respond({ status, body }: { status: number; body: string }) {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status }));
}

/** Answers fetch with Resend's error JSON. */
function reject({ status, name, message }: { status: number; name: string; message: string }) {
	return respond({ status, body: JSON.stringify({ statusCode: status, name, message }) });
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("send", () => {
	it("posts the email with its key and signal, and returns its id", async () => {
		const fetch = respond({ status: 200, body: JSON.stringify({ id: ID }) });
		const { signal } = new AbortController();
		const replied = { ...email, replyTo: "hr@example.com" };

		const id = await resend.send(replied, { signal });

		expect(id).toBe(ID);
		expect(fetch).toHaveBeenCalledWith(ENDPOINT, {
			method: "POST",
			headers: {
				authorization: `Bearer ${API_KEY}`,
				"content-type": "application/json",
				"idempotency-key": email.idempotencyKey,
			},
			body: body(replied),
			signal,
		});
	});

	it("sends only the fields an email has, leaving out an unset reply-to", async () => {
		const fetch = respond({ status: 200, body: JSON.stringify({ id: ID }) });
		const wider = { ...email, bcc: "spy@example.com" };

		await resend.send(wider);

		expect(fetch).toHaveBeenCalledWith(ENDPOINT, expect.objectContaining({ body: body(email) }));
	});

	it("rejects with Resend's status, error name and message", async () => {
		const rejection = { status: 429, name: "rate_limit_exceeded", message: "Too many requests" };
		reject(rejection);

		await expect(resend.send(email)).rejects.toMatchObject({
			name: "ResendError",
			status: rejection.status,
			code: rejection.name,
			message: `Resend answered HTTP ${rejection.status}: ${rejection.message}`,
		});
	});

	it.each([
		{ status: 429, name: "rate_limit_exceeded", retryable: true },
		{ status: 409, name: "concurrent_idempotent_requests", retryable: true },
		{ status: 500, name: "application_error", retryable: true },
		{ status: 429, name: "daily_quota_exceeded", retryable: false },
		{ status: 409, name: "invalid_idempotent_request", retryable: false },
		{ status: 422, name: "validation_error", retryable: false },
	])("marks $status $name retryable: $retryable", async ({ status, name, retryable }) => {
		reject({ status, name, message: name });

		await expect(resend.send(email)).rejects.toMatchObject({ code: name, retryable });
	});

	it("keeps a non-JSON rejection's body out of its message", async () => {
		const page = { status: 502, body: "<html>Bad Gateway</html>" };
		respond(page);

		await expect(resend.send(email)).rejects.toMatchObject({
			...page,
			code: null,
			retryable: true,
			message: `Resend answered HTTP ${page.status}`,
		});
	});

	it("throws when a success has no id", async () => {
		respond({ status: 200, body: JSON.stringify({}) });

		await expect(resend.send(email)).rejects.toThrow(ZodError);
	});
});
