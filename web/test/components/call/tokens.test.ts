import { describe, expect, it, vi } from "vitest";

import { joinTokens } from "@/components/call/tokens";

const CONNECTION = { serverUrl: "wss://livekit.test", participantToken: "token" };

/** Whether a fetch is still waiting once everything ready to run has run. */
async function isWaiting(fetch: Promise<unknown>): Promise<boolean> {
	const waiting = Symbol("waiting");
	const first = await Promise.race([fetch, Promise.resolve(waiting)]);
	return first === waiting;
}

describe("joinTokens", () => {
	it("opens no call as the page mounts", async () => {
		const connect = vi.fn(async () => CONNECTION);
		const tokens = joinTokens(connect);

		expect(await isWaiting(tokens.source.fetch())).toBe(true);
		expect(connect).not.toHaveBeenCalled();
	});

	it("opens the call once for a join, and not as it ends", async () => {
		const connect = vi.fn(async () => CONNECTION);
		const tokens = joinTokens(connect);

		tokens.arm();
		await expect(tokens.source.fetch()).resolves.toEqual(CONNECTION);

		expect(await isWaiting(tokens.source.fetch())).toBe(true);
		expect(connect).toHaveBeenCalledTimes(1);
	});

	it("rejects a join to an interview that is over, and nothing after it", async () => {
		const connect = vi.fn(() => Promise.reject(new Error("The screening interview is not open")));
		const tokens = joinTokens(connect);

		tokens.arm();
		await expect(tokens.source.fetch()).rejects.toThrow("not open");

		expect(await isWaiting(tokens.source.fetch())).toBe(true);
	});

	it("opens the call again for each join", async () => {
		const connect = vi.fn(async () => CONNECTION);
		const tokens = joinTokens(connect);

		tokens.arm();
		await tokens.source.fetch();
		tokens.arm();
		await tokens.source.fetch();

		expect(connect).toHaveBeenCalledTimes(2);
	});

	it("opens no call once disarmed", async () => {
		const connect = vi.fn(async () => CONNECTION);
		const tokens = joinTokens(connect);

		tokens.arm();
		tokens.disarm();

		expect(await isWaiting(tokens.source.fetch())).toBe(true);
		expect(connect).not.toHaveBeenCalled();
	});
});
