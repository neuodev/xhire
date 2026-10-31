import { afterEach, describe, expect, it, vi } from "vitest";

import { msOf, sleep } from "@/time";

afterEach(() => {
	vi.useRealTimers();
});

describe("msOf", () => {
	it("reads a duration written with its unit", () => {
		expect(msOf("500ms")).toBe(500);
		expect(msOf("2s")).toBe(2_000);
		expect(msOf("1.5 minutes")).toBe(90_000);
	});

	it("takes a number as milliseconds already", () => {
		expect(msOf(2_000)).toBe(2_000);
	});
});

describe("sleep", () => {
	it("resolves once the duration has passed, and not before", async () => {
		vi.useFakeTimers();
		const done = vi.fn();

		void sleep("2s").then(done);
		await vi.advanceTimersByTimeAsync(1_999);
		expect(done).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);

		expect(done).toHaveBeenCalledOnce();
	});
});
