import { afterEach, describe, expect, it, vi } from "vitest";

import { Waha, type WhatsAppText } from "@/waha";

/** Our WAHA server on this machine. */
const BASE_URL = "http://localhost:3100";

/** The API key the tests send WAHA. */
const KEY = "waha_test";

const waha = new Waha({ url: BASE_URL, key: KEY });

const message: WhatsAppText = { to: "12025550123", text: "Your interview is tomorrow at 10" };

/** Errors recorded from our WAHA (2026.9.2, GOWS): a wrong key, and no number linked. */
const ERRORS = [
	{ status: 401, body: JSON.stringify({ message: "Unauthorized", statusCode: 401 }) },
	{
		status: 422,
		body: JSON.stringify({ error: 'Session "default" does not exist', session: "default" }),
	},
];

/** Answers fetch with this status and body, and returns the mock to inspect it. */
function answerFetch({ status, body }: { status: number; body: string }) {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(body, { status }));
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe("send", () => {
	it("posts the text to the default session with the key and signal", async () => {
		const fetchMock = answerFetch({ status: 201, body: "{}" });
		const { signal } = new AbortController();

		await waha.send(message, { signal });

		expect(fetchMock).toHaveBeenCalledWith(`${BASE_URL}/api/sendText`, {
			method: "POST",
			headers: { "x-api-key": KEY, "content-type": "application/json" },
			body: JSON.stringify({ session: "default", chatId: "12025550123@c.us", text: message.text }),
			signal,
		});
	});

	it.each(ERRORS)("throws a $status with its status and body", async (error) => {
		answerFetch(error);

		await expect(waha.send(message)).rejects.toMatchObject({
			name: "WahaError",
			...error,
			message: `WAHA answered HTTP ${error.status}`,
		});
	});
});
