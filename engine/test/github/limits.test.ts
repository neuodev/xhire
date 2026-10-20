import { describe, expect, it } from "vitest";

import { retryAt } from "@/github/limits";

/** The clock, in ms since the epoch. */
const NOW = Date.UTC(2026, 9, 20, 17, 0);

/** When GitHub's limit resets, in seconds since the epoch. */
const RESET_S = 1_800_000_000;

describe("retryAt", () => {
	it("waits what Retry-After says first, as GitHub asks", () => {
		const headers = {
			"retry-after": "30",
			"x-ratelimit-remaining": "0",
			"x-ratelimit-reset": String(RESET_S),
		};
		expect(retryAt(headers, NOW)).toBe(NOW + 30_000);
	});

	it("waits for the reset, and a second past it, once no request is left", () => {
		const headers = { "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_S) };
		expect(retryAt(headers, NOW)).toBe(RESET_S * 1000 + 1000);
	});

	it("waits a minute when GitHub says nothing of when, or the reset is not yet reached", () => {
		expect(retryAt({}, NOW)).toBe(NOW + 60_000);
		expect(retryAt({ "x-ratelimit-remaining": "12", "x-ratelimit-reset": "1" }, NOW)).toBe(
			NOW + 60_000,
		);
		expect(retryAt({ "retry-after": "soon" }, NOW)).toBe(NOW + 60_000);
	});
});
