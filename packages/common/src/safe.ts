import { type Duration, msOf, sleep } from "@/time";

/** Exported as a type only: results come from the safe* functions, never `new`. */
export type { Result };

class Result<T> {
	/** Exactly one of the two is set; `failure` being undefined is what marks success. */
	private constructor(
		private readonly value: T | undefined,
		private readonly failure: Error | undefined,
	) {}

	static ok<T>(value: T): Result<T> {
		return new Result<T>(value, undefined);
	}

	static err<T>(error: Error): Result<T> {
		return new Result<T>(undefined, error);
	}

	/** Rust's unwrap, or expect when given a message; the message wraps the error as its cause. */
	unwrap(message?: string): T {
		if (this.failure === undefined) return this.value as T;
		throw message === undefined ? this.failure : new Error(message, { cause: this.failure });
	}

	error(): Error | undefined {
		return this.failure;
	}

	/** Type predicates, so that after the check error() is typed Error or undefined, not both. */
	errored(): this is Errored<T> {
		return this.failure !== undefined;
	}

	succeeded(): this is Succeeded<T> {
		return this.failure === undefined;
	}
}

interface Errored<T> extends Result<T> {
	error(): Error;
}

interface Succeeded<T> extends Result<T> {
	error(): undefined;
}

export function safe<T>(fn: () => T): Result<T> {
	try {
		return Result.ok(fn());
	} catch (error) {
		return Result.err(toError(error));
	}
}

/** Awaited, a Result; or unwrapped in one step with `await safePromise(p).unwrap()`. */
export type SafePromise<T> = Promise<Result<T>> & { unwrap(message?: string): Promise<T> };

export function safeAsync<T>(fn: () => Promise<T>): SafePromise<T> {
	// Awaiting inside the try also catches a callback that throws before returning its promise.
	const result = (async () => {
		try {
			return Result.ok(await fn());
		} catch (error) {
			return Result.err<T>(toError(error));
		}
	})();
	// Attached rather than subclassing Promise, whose then() would construct the subclass.
	// Created on call, so a result nobody unwraps never becomes an unhandled rejection.
	return Object.assign(result, {
		unwrap: (message?: string) => result.then((settled) => settled.unwrap(message)),
	});
}

export function safePromise<T>(promise: Promise<T>): SafePromise<T> {
	return safeAsync(() => promise);
}

/**
 * How to try again, as Temporal's retry policy is: how many attempts in all, and how long to wait
 * after each failure, the first wait growing by the coefficient each time, up to the maximum:
 *   { maximumAttempts: 3, initialInterval: "500ms", backoffCoefficient: 2, maximumInterval: "5s" }
 *     → waits 500 ms after the 1st failure, 1 s after the 2nd; the 3rd is the last
 *   { maximumAttempts: 5, initialInterval: "2s", backoffCoefficient: 1, maximumInterval: "2s" }
 *     → waits 2 s after each of the first four failures
 */
export type RetryPolicy = {
	/** Attempts in all, the first included: 1 never tries again. */
	maximumAttempts: number;
	/** The wait after the first failure: "500ms", "2s". */
	initialInterval: Duration;
	/** What each wait is multiplied by for the next: 2 doubles it, 1 keeps it. */
	backoffCoefficient: number;
	/** The longest a wait grows to: "5s". */
	maximumInterval: Duration;
};

/**
 * Runs `fn`, and again after a wait each time it fails, as `policy` says (RetryPolicy); its
 * Result is the first success, or the last failure:
 *   3 attempts: fails, fails, succeeds → its value, after waits of 500 and 1,000 ms
 *   3 attempts: fails three times → the third failure, after the same two waits
 *   1 attempt: fails → that failure, at once
 */
export function safeRetry<T>(fn: () => Promise<T>, policy: RetryPolicy): SafePromise<T> {
	return safeAsync(async () => {
		for (let attempt = 1; ; attempt += 1) {
			const result = await safeAsync(fn);
			if (result.succeeded() || attempt >= policy.maximumAttempts) return result.unwrap();
			await sleep(retryInterval(policy, attempt));
		}
	});
}

/**
 * How long to wait after the attempt that failed, in ms: the initial interval, times the
 * coefficient once for each failure before, held at the maximum:
 *   "500ms", coefficient 2, maximum "5s": after the 1st → 500 × 2⁰ = 500; the 3rd → 500 × 2² =
 *   2,000; the 5th → 500 × 2⁴ = 8,000, held at 5,000
 */
export function retryInterval(policy: RetryPolicy, attempt: number): number {
	const grown = msOf(policy.initialInterval) * policy.backoffCoefficient ** (attempt - 1);
	return Math.min(grown, msOf(policy.maximumInterval));
}

/**
 * Anything can be thrown; wrapping non-Errors keeps error().message safe to read, and the
 * original value stays reachable as the cause.
 */
function toError(thrown: unknown): Error {
	return thrown instanceof Error ? thrown : new Error(String(thrown), { cause: thrown });
}
