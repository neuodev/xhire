import { CLOUDFLARE_ACCOUNT_ID } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { CloudflareEmail, type Email } from "@/email";

/** Answers the next request, and returns the mock to inspect it. */
function respond(status: number, body: unknown) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

afterEach(() => {
	vi.restoreAllMocks();
});

const cloudflare = new CloudflareEmail({ token: "cloudflare-token" });

const email: Email = {
	to: "sara@example.com",
	subject: "Your interview",
	html: "<p>Hi Sara</p>",
	text: "Hi Sara",
	replyTo: "hr@example.com",
};

describe("send", () => {
	it("sends the email from our address and returns its id", async () => {
		const fetch = respond(200, { success: true, errors: [], result: { message_id: "m_1" } });
		const { signal } = new AbortController();

		const id = await cloudflare.send(email, { signal });

		expect(id).toBe("m_1");
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe(
			`https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/email/sending/send`,
		);
		expect(init).toMatchObject({
			method: "POST",
			headers: { authorization: "Bearer cloudflare-token" },
		});
		expect(init?.signal).toBe(signal);
		expect(JSON.parse(String(init?.body))).toEqual({
			from: { address: "noreply@xhire.net", name: "xhire" },
			to: "sara@example.com",
			subject: "Your interview",
			html: "<p>Hi Sara</p>",
			text: "Hi Sara",
			reply_to: "hr@example.com",
		});
	});

	it("throws Cloudflare's status and body when it refuses the email", async () => {
		const body = { success: false, errors: [{ code: 10001, message: "invalid_request_schema" }] };
		respond(400, body);

		const error = await cloudflare.send(email).catch((e) => e);

		expect(error).toMatchObject({
			name: "EmailRequestRejected",
			status: 400,
			detail: JSON.stringify(body),
		});
	});

	it("throws when Cloudflare's answer has no id", async () => {
		respond(200, { success: true, errors: [], result: {} });

		await expect(cloudflare.send(email)).rejects.toThrow(ZodError);
	});
});
