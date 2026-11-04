import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type RetryPolicy, retryInterval, safe } from "@/safe";

describe("safe, given a function", () => {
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

describe("safe, given a function returning a promise", () => {
	it("resolves to the value of a promise that succeeds", async () => {
		expect((await safe(async () => "done")).unwrap()).toBe("done");
		await expect(safe(async () => "done").unwrap()).resolves.toBe("done");
	});

	it("captures a rejection", async () => {
		const rejected = await safe(async () => {
			throw new Error("later");
		});

		expect(rejected.error()?.message).toBe("later");
	});

	it("rejects when unwrapped in one step with a message", async () => {
		await expect(
			safe(async () => {
				throw new Error("boom");
			}).unwrap("could not do it"),
		).rejects.toThrow("could not do it");
	});

	it("treats anything that awaits like a promise as one", async () => {
		// biome-ignore lint/suspicious/noThenProperty: a thenable that is not a Promise is what this tests.
		const thenable: PromiseLike<number> = { then: (done) => Promise.resolve(1).then(done) };

		expect((await safe(() => thenable)).unwrap()).toBe(1);
	});
});

describe("safe, given a function typed to return a promise, which throws before it does", () => {
	/** A call that throws while working out what to return. */
	function throwsFirst(): Promise<number> {
		throw new Error("now");
	}

	it("gives a plain Result when awaited, as any promise would", async () => {
		const result = await safe(throwsFirst);

		expect(result.error()?.message).toBe("now");
		expect("then" in result).toBe(false);
	});

	it("goes down .then, as a promise does", async () => {
		const message = await safe(throwsFirst).then((result) => result.error()?.message);

		expect(message).toBe("now");
	});

	it("takes .catch and .finally, as a promise does, and never rejects", async () => {
		const finished = vi.fn();

		const caught = await safe(throwsFirst).catch(() => "rejected");
		await safe(throwsFirst).finally(finished);

		expect(caught).not.toBe("rejected");
		expect(finished).toHaveBeenCalledOnce();
	});

	it("fails when unwrapped in one step, inside an await", async () => {
		const unwrap = async () => await safe(throwsFirst).unwrap("could not do it");

		await expect(unwrap()).rejects.toThrow("could not do it");
	});
});

describe("safe, given a promise", () => {
	it("settles it", async () => {
		expect((await safe(Promise.resolve(1))).unwrap()).toBe(1);
		expect((await safe(Promise.reject(new Error("no")))).errored()).toBe(true);
	});

	it("turns a rejection with a non-Error into an Error, keeping it as the cause", async () => {
		const result = await safe(Promise.reject("a string"));

		expect(result.error()?.message).toBe("a string");
		expect(result.error()?.cause).toBe("a string");
	});

	it("unwraps in one step", async () => {
		await expect(safe(Promise.resolve(1)).unwrap()).resolves.toBe(1);
		await expect(safe(Promise.reject(new Error("no"))).unwrap("saving")).rejects.toThrow("saving");
	});
});

describe("safe's types", () => {
	it("says by its type what comes back", async () => {
		// A Result at once, with no await: these would not compile on a SafePromise.
		expect(safe(() => 1).unwrap() + 1).toBe(2);
		expect(safe(() => JSON.parse("1")).succeeded()).toBe(true);
		expect(safe(() => null).unwrap()).toBeNull();
		expect(safe(() => undefined).unwrap()).toBeUndefined();

		// A SafePromise, whose unwrap gives a promise of the value.
		const doubled: Promise<number> = safe(async () => 1).unwrap();
		const given: Promise<number> = safe(Promise.resolve(1)).unwrap();
		expect(await doubled).toBe(1);
		expect(await given).toBe(1);
	});

	it("says either, for a function whose return type says nothing, which awaiting settles", async () => {
		const returnsPromise = (): unknown => Promise.resolve(1);
		const returnsValue = (): unknown => 1;

		// Awaited, a Result, whichever it was: this would not compile on the union itself.
		expect((await safe(returnsPromise)).unwrap()).toBe(1);
		expect((await safe(returnsValue)).unwrap()).toBe(1);
	});

	it("takes a policy only with a function, as a promise has already started", () => {
		const policy: RetryPolicy = {
			maximumAttempts: 1,
			initialInterval: 1,
			backoffCoefficient: 1,
			maximumInterval: 1,
		};

		// @ts-expect-error a promise cannot be tried again
		safe(Promise.resolve(1), policy);
		// @ts-expect-error only what returns a promise can wait between attempts
		safe(() => 1, policy);
	});
});

describe("safe, given a function and a policy", () => {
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

		const retried = safe(fn, POLICY);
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

		const retried = safe(fn, POLICY);
		await vi.advanceTimersByTimeAsync(500 + 1_000);

		expect((await retried).error()?.message).toBe("failure 3");
		expect(calls.count).toBe(3);
	});

	it("waits for nothing when it succeeds at once, or has one attempt only", async () => {
		expect((await safe(flaky(0).fn, POLICY)).unwrap()).toBe("done");
		expect((await safe(flaky(1).fn, { ...POLICY, maximumAttempts: 1 })).errored()).toBe(true);
	});

	it("tries again after a throw before the promise exists", async () => {
		const calls = { count: 0 };
		const fn = (): Promise<string> => {
			calls.count += 1;
			if (calls.count === 1) throw new Error("now");
			return Promise.resolve("done");
		};

		const retried = safe(fn, POLICY);
		await vi.advanceTimersByTimeAsync(500);

		expect((await retried).unwrap()).toBe("done");
	});

	it("unwraps in one step, as any promise given does", async () => {
		const unwrapped = safe(flaky(1).fn, POLICY).unwrap();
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
		expect([1, 2, 3, 4, 5].map((attempt) => retryInterval({ policy, attempt }))).toEqual([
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

		expect([1, 4].map((attempt) => retryInterval({ policy, attempt }))).toEqual([2_000, 2_000]);
	});
});
