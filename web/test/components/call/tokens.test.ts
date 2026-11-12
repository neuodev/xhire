import { describe, expect, it } from "vitest";

import { joinTokens } from "@/components/call/tokens";

/** A join's connection, as `connect` answers it. */
const CONNECTION = { serverUrl: "wss://livekit.test", participantToken: "token" };

/** Another join's, to tell the two apart. */
const NEXT = { serverUrl: "wss://livekit.test", participantToken: "next" };

/** Whether a fetch is still waiting once everything ready to run has run. */
async function isWaiting(fetch: Promise<unknown>): Promise<boolean> {
	const waiting = Symbol("waiting");
	const first = await Promise.race([fetch, Promise.resolve(waiting)]);
	return first === waiting;
}

describe("joinTokens", () => {
	it("hands nothing out as the page mounts", async () => {
		const tokens = joinTokens();

		expect(await isWaiting(tokens.source.fetch())).toBe(true);
	});

	it("hands out the join's connection once, and nothing as it ends", async () => {
		const tokens = joinTokens();

		tokens.arm(CONNECTION);
		await expect(tokens.source.fetch()).resolves.toEqual(CONNECTION);

		expect(await isWaiting(tokens.source.fetch())).toBe(true);
	});

	it("hands out each join's own connection", async () => {
		const tokens = joinTokens();

		tokens.arm(CONNECTION);
		await tokens.source.fetch();
		tokens.arm(NEXT);

		await expect(tokens.source.fetch()).resolves.toEqual(NEXT);
	});

	it("hands nothing out once disarmed", async () => {
		const tokens = joinTokens();

		tokens.arm(CONNECTION);
		tokens.disarm();

		expect(await isWaiting(tokens.source.fetch())).toBe(true);
	});
});
