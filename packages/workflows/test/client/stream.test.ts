import { asSessionId } from "@xhire/common";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AgentStream } from "@/client";
import { verifyTicket } from "@/stream";

const sessionId = asSessionId("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const now = 1_760_800_000_000;

afterEach(() => {
	vi.restoreAllMocks();
});

describe("stream.publish", () => {
	const stream = new AgentStream({ url: "http://localhost:8787", secret: "stream-secret" });

	it("posts the messages to the session's stream, with the secret", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(new Response(null, { status: 204 }));

		await stream.publish(sessionId, [{ kind: "saved", seq: 3 }]);

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toBe(`http://localhost:8787/streams/${sessionId}`);
		expect(init).toMatchObject({
			method: "POST",
			headers: { authorization: "Bearer stream-secret" },
		});
		expect(JSON.parse(String(init?.body))).toEqual([{ kind: "saved", seq: 3 }]);
	});

	it("throws with the Worker's answer when it refuses", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("forbidden", { status: 403 }));

		await expect(stream.publish(sessionId, [{ kind: "saved", seq: 3 }])).rejects.toThrow(
			`The stream refused POST /streams/${sessionId} (HTTP 403): forbidden`,
		);
	});

	it("refuses to publish nothing", async () => {
		const fetch = vi.spyOn(globalThis, "fetch");

		await expect(stream.publish(sessionId, [])).rejects.toThrow();
		expect(fetch).not.toHaveBeenCalled();
	});
});

describe("stream.watchUrl", () => {
	it("is a WebSocket address with a ticket for the session", async () => {
		const stream = new AgentStream({ url: "http://localhost:8787", secret: "stream-secret" });

		const address = new URL(await stream.watchUrl(sessionId, now));

		expect(`${address.origin}${address.pathname}`).toBe(`ws://localhost:8787/streams/${sessionId}`);
		const ticket = address.searchParams.get("ticket");
		if (ticket === null) throw new Error("the address should carry a ticket");
		expect(await verifyTicket({ ticket, sessionId, secret: "stream-secret", now })).toBe(true);
	});

	it("is secure when the Worker is", async () => {
		const stream = new AgentStream({ url: "https://xhire.net", secret: "stream-secret" });

		expect(await stream.watchUrl(sessionId, now)).toMatch(
			new RegExp(`^wss://xhire\\.net/streams/${sessionId}\\?ticket=`),
		);
	});
});
