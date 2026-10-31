import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type RetryPolicy, retryInterval, safe, safeAsync, safePromise, safeRetry } from "@/safe";

describe("safe", () => {
	it("returns the value of a function that succeeds", () => {
		const result = safe(() => 42);

		expect(result.succeeded()).toBe(true);
		expect(result.errored()).toBe(false);
		expect(result.error()).toBeUndefined();
		expect(result.unwrap()).toBe(42);
	});

	it("captures what a failing function throws", () => {
		const result = safe(() => {
			throw new Error("boom");
		});

		expect(result.errored()).toBe(true);
		expect(result.succeeded()).toBe(false);
		expect(result.error()?.message).toBe("boom");
		expect(() => result.unwrap()).toThrow("boom");
	});

	it("wraps the error in a message when unwrapping with one", () => {
		const result = safe(() => {
			throw new Error("boom");
		});

		expect(() => result.unwrap("could not do it")).toThrow("could not do it");
	});

	it("turns a thrown non-Error into an Error, keeping it as the cause", () => {
		const result = safe(() => {
			throw "a string";
		});

		expect(result.error()?.message).toBe("a string");
		expect(result.error()?.cause).toBe("a string");
	});
});

describe("safeAsync", () => {
	it("resolves to the value of a promise that succeeds", async () => {
		expect((await safeAsync(async () => "done")).unwrap()).toBe("done");
		await expect(safeAsync(async () => "done").unwrap()).resolves.toBe("done");
	});

	it("captures a rejection, and a throw before the promise exists", async () => {
		const rejected = await safeAsync(async () => {
			throw new Error("later");
		});
		const thrown = await safeAsync(() => {
			throw new Error("now");
		});

		expect(rejected.error()?.message).toBe("later");
		expect(thrown.error()?.message).toBe("now");
	});

	it("rejects when unwrapped in one step with a message", async () => {
		await expect(
			safeAsync(async () => {
				throw new Error("boom");
			}).unwrap("could not do it"),
		).rejects.toThrow("could not do it");
	});
});

describe("safePromise", () => {
	it("settles an existing promise", async () => {
		expect((await safePromise(Promise.resolve(1))).unwrap()).toBe(1);
		expect((await safePromise(Promise.reject(new Error("no")))).errored()).toBe(true);
	});
});

describe("safeRetry", () => {
	/** A call that fails `failures` times, then answers "done"; and how often it was called. */
	function flaky(failures: number) {
		const calls = { count: 0 };
		const fn = async () => {
			calls.count += 1;
			if (calls.count <= failures) throw new Error(`failure ${calls.count}`);
			return "done";
		};
		return { fn, calls };
	}

	/** Three attempts, 500 ms after the first failure, doubling, up to 5 s. */
	const POLICY: RetryPolicy = {
		maximumAttempts: 3,
		initialInterval: "500ms",
		backoffCoefficient: 2,
		maximumInterval: "5s",
	};

	beforeEach(() => {
		vi.useFakeTimers();
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	it("tries again after each wait, growing, and gives the first success", async () => {
		const { fn, calls } = flaky(2);

		const retried = safeRetry(fn, POLICY);
		await vi.advanceTimersByTimeAsync(0);
		expect(calls.count).toBe(1);
		// The 1st wait: 500 ms.
		await vi.advanceTimersByTimeAsync(499);
		expect(calls.count).toBe(1);
		await vi.advanceTimersByTimeAsync(1);
		expect(calls.count).toBe(2);
		// The 2nd wait: 500 × 2 = 1,000 ms.
		await vi.advanceTimersByTimeAsync(999);
		expect(calls.count).toBe(2);
		await vi.advanceTimersByTimeAsync(1);

		expect((await retried).unwrap()).toBe("done");
		expect(calls.count).toBe(3);
	});

	it("gives the last failure once the attempts run out", async () => {
		const { fn, calls } = flaky(5);

		const retried = safeRetry(fn, POLICY);
		await vi.advanceTimersByTimeAsync(500 + 1_000);

		expect((await retried).error()?.message).toBe("failure 3");
		expect(calls.count).toBe(3);
	});

	it("waits for nothing when it succeeds at once, or has one attempt only", async () => {
		expect((await safeRetry(flaky(0).fn, POLICY)).unwrap()).toBe("done");
		expect((await safeRetry(flaky(1).fn, { ...POLICY, maximumAttempts: 1 })).errored()).toBe(true);
	});

	it("unwraps in one step, as safeAsync does", async () => {
		const unwrapped = safeRetry(flaky(1).fn, POLICY).unwrap();
		await vi.advanceTimersByTimeAsync(500);

		await expect(unwrapped).resolves.toBe("done");
	});
});

describe("retryInterval", () => {
	it("grows the first wait by the coefficient each failure, held at the maximum", () => {
		const policy: RetryPolicy = {
			maximumAttempts: 10,
			initialInterval: "500ms",
			backoffCoefficient: 2,
			maximumInterval: "5s",
		};

		// 500 × 2⁰, × 2¹, × 2², × 2³ = 4,000, × 2⁴ = 8,000 held at 5,000.
		expect([1, 2, 3, 4, 5].map((attempt) => retryInterval(policy, attempt))).toEqual([
			500, 1_000, 2_000, 4_000, 5_000,
		]);
	});

	it("waits the same each time with a coefficient of 1, and takes milliseconds as numbers", () => {
		const policy: RetryPolicy = {
			maximumAttempts: 5,
			initialInterval: 2_000,
			backoffCoefficient: 1,
			maximumInterval: 2_000,
		};

		expect([1, 4].map((attempt) => retryInterval(policy, attempt))).toEqual([2_000, 2_000]);
	});
});
