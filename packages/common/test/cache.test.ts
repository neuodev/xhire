import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { cached } from "@/cache";

beforeEach(() => {
	vi.useFakeTimers();
});

afterEach(() => {
	vi.useRealTimers();
});

describe("cached", () => {
	it("waits for the first call", () => {
		const load = vi.fn(async () => 1);
		cached(load, "1m");
		expect(load).not.toHaveBeenCalled();
	});

	it("keeps the value until its time is up, then loads it again", async () => {
		let count = 0;
		const load = vi.fn(async () => {
			count += 1;
			return count;
		});
		const read = cached(load, "1m");

		expect(await read()).toBe(1);
		vi.advanceTimersByTime(59_999);
		expect(await read()).toBe(1);
		vi.advanceTimersByTime(1);
		expect(await read()).toBe(2);
		expect(load).toHaveBeenCalledTimes(2);
	});

	it("shares a load still under way with the calls made meanwhile", async () => {
		const load = vi.fn(async () => "done");
		const read = cached(load, "1m");

		const [first, second] = await Promise.all([read(), read()]);

		expect([first, second]).toEqual(["done", "done"]);
		expect(load).toHaveBeenCalledOnce();
	});

	it("drops a load that fails, so the next call tries again", async () => {
		const load = vi
			.fn<() => Promise<string>>()
			.mockRejectedValueOnce(new Error("down"))
			.mockResolvedValueOnce("up");
		const read = cached(load, "1m");

		await expect(read()).rejects.toThrow("down");
		expect(await read()).toBe("up");
		expect(load).toHaveBeenCalledTimes(2);
	});

	it("keeps a newer load when an older one fails after it", async () => {
		/** The older load, failing once the test says so. */
		const failing = { reject: (_error: Error) => {} };
		const late = new Promise<string>((_resolve, reject) => {
			failing.reject = reject;
		});
		const load = vi
			.fn<() => Promise<string>>()
			.mockReturnValueOnce(late)
			.mockResolvedValueOnce("newer");
		const read = cached(load, "1m");

		const older = read();
		vi.advanceTimersByTime(60_000);
		expect(await read()).toBe("newer");
		failing.reject(new Error("late"));
		await expect(older).rejects.toThrow("late");

		expect(await read()).toBe("newer");
		expect(load).toHaveBeenCalledTimes(2);
	});
});
