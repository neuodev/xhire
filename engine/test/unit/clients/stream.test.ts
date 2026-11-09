import { asSessionId } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { publish } from "@/clients/stream";

const sessionId = asSessionId("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

beforeEach(() => {
	vi.stubEnv("STREAM_URL", "http://localhost:8787");
	vi.stubEnv("STREAM_SECRET", "stream-secret");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("publish", () => {
	it("posts to the session's stream on web, with the secret", async () => {
		const fetch = vi
			.spyOn(globalThis, "fetch")
			.mockResolvedValue(new Response(null, { status: 204 }));

		await publish(sessionId, [{ kind: "saved", seq: 4 }]);

		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(String(url)).toBe(`http://localhost:8787/streams/${sessionId}`);
		expect(init).toMatchObject({ headers: { authorization: "Bearer stream-secret" } });
	});

	it("logs and drops a publish that fails, as the pages read D1 anyway", async () => {
		vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("connection refused"));
		const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);

		await publish(sessionId, [{ kind: "saved", seq: 4 }]);

		expect(warn).toHaveBeenCalledWith(expect.stringContaining("connection refused"));
	});
});
