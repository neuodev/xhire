import { afterEach, describe, expect, it, vi } from "vitest";
import { ZodError } from "zod";

import { CloudflareEmail, type Email } from "@/email";

/** Answers the next request with this status and JSON body, and returns the mock to inspect it. */
function answerFetch(status: number, body: unknown) {
	return vi
		.spyOn(globalThis, "fetch")
		.mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

afterEach(() => {
	vi.restoreAllMocks();
});

const cloudflare = new CloudflareEmail({ accountId: "account", token: "cloudflare-token" });

const email: Email = {
	to: "galal@example.com",
	subject: "Your interview",
	html: "<p>Hi Galal</p>",
	text: "Hi Galal",
	replyTo: "hr@example.com",
};

describe("send", () => {
	it("sends the email from our address and returns its id", async () => {
		const fetchMock = answerFetch(200, {
			success: true,
			errors: [],
			result: { message_id: "m_1" },
		});
		const { signal } = new AbortController();

		const id = await cloudflare.send(email, { signal });

		expect(id).toBe("m_1");
		const [url, init] = fetchMock.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.cloudflare.com/client/v4/accounts/account/email/sending/send");
		expect(init).toMatchObject({
			method: "POST",
			headers: { authorization: "Bearer cloudflare-token" },
		});
		expect(init?.signal).toBe(signal);
		expect(JSON.parse(String(init?.body))).toEqual({
			from: { address: "noreply@xhire.net", name: "Xhire" },
			to: "galal@example.com",
			subject: "Your interview",
			html: "<p>Hi Galal</p>",
			text: "Hi Galal",
			reply_to: "hr@example.com",
		});
	});

	it("throws Cloudflare's status and body when it answers with an error", async () => {
		const body = { success: false, errors: [{ code: 10001, message: "invalid_request_schema" }] };
		answerFetch(400, body);

		const error = await cloudflare.send(email).catch((e) => e);

		expect(error).toMatchObject({
			name: "HttpError",
			service: "Cloudflare Email",
			status: 400,
			detail: JSON.stringify(body),
		});
	});

	it("throws the network failure as its cause when Cloudflare does not answer", async () => {
		const unreachable = new TypeError("fetch failed");
		vi.spyOn(globalThis, "fetch").mockRejectedValue(unreachable);

		const error = await cloudflare.send(email).catch((e) => e);

		expect(error).toMatchObject({ message: "Cloudflare Email did not answer" });
		expect(error.cause).toBe(unreachable);
	});

	it("throws the read failure as its cause when Cloudflare's answer breaks off", async () => {
		const reset = new Error("connection reset");
		const broken = new ReadableStream({ start: (controller) => controller.error(reset) });
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(broken, { status: 200 }));

		const error = await cloudflare.send(email).catch((e) => e);

		expect(error).toMatchObject({
			message: "Cloudflare Email's HTTP 200 answer broke off mid-read",
		});
		expect(error.cause).toBe(reset);
	});

	it("throws the body, the parse failure as its cause, when Cloudflare's answer has no id", async () => {
		const body = { success: true, errors: [], result: {} };
		answerFetch(200, body);

		const error = await cloudflare.send(email).catch((e) => e);

		expect(error).toMatchObject({
			message: `Cloudflare Email answered HTTP 200 with no message id: ${JSON.stringify(body)}`,
		});
		expect(error.cause).toBeInstanceOf(ZodError);
	});

	it("throws the body, the parse failure as its cause, when Cloudflare's answer is not JSON", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			new Response("<html>Bad gateway</html>", { status: 200 }),
		);

		const error = await cloudflare.send(email).catch((e) => e);

		expect(error).toMatchObject({
			message: "Cloudflare Email answered HTTP 200 with no message id: <html>Bad gateway</html>",
		});
		expect(error.cause).toBeInstanceOf(SyntaxError);
	});
});
