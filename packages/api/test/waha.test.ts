import { afterEach, describe, expect, it, vi } from "vitest";

import { createWaha, type WhatsAppText } from "@/waha";

const BASE_URL = "http://localhost:3100";
const API_KEY = "waha_test";

const waha = createWaha({ url: BASE_URL, apiKey: API_KEY });

const message: WhatsAppText = { to: "12025550123", text: "Your interview is tomorrow at 10" };

/** Rejections recorded from our WAHA (2026.9.2, GOWS): a wrong key, and no number linked. */
const REJECTIONS = [
	{ status: 401, body: JSON.stringify({ message: "Unauthorized", statusCode: 401 }) },
	{
		status: 422,
		body: JSON.stringify({ error: 'Session "default" does not exist', session: "default" }),
	},
];

/** Answers fetch with this status and body, and returns the mock to inspect it. */
function respond({ status, body }: { status: number; body: string }) {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status }));
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("send", () => {
	it("posts the text to the default session with the key and signal", async () => {
		const fetch = respond({ status: 201, body: "{}" });
		const { signal } = new AbortController();

		await waha.send(message, { signal });

		expect(fetch).toHaveBeenCalledWith(`${BASE_URL}/api/sendText`, {
			method: "POST",
			headers: { "x-api-key": API_KEY, "content-type": "application/json" },
			body: JSON.stringify({ session: "default", chatId: "12025550123@c.us", text: message.text }),
			signal,
		});
	});

	it.each(REJECTIONS)("rejects a $status with its status and body", async (rejection) => {
		respond(rejection);

		await expect(waha.send(message)).rejects.toMatchObject({
			name: "WahaError",
			...rejection,
			message: `WAHA answered HTTP ${rejection.status}`,
		});
	});
});
