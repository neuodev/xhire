import { setTimeout } from "node:timers/promises";
import { safeAsync } from "@xhire/common";

/**
 * The waits before each retry of a failed request, in ms. A service may refuse a request now and
 * then (LeetCode answers an nginx 404 to a query that works a moment later), and that passes
 * within seconds.
 */
const RETRY_DELAYS_MS = [2_000, 4_000, 8_000, 16_000];

/** Runs the task, trying again after each wait in RETRY_DELAYS_MS; throws the last failure. */
export async function retrying<T>(task: () => Promise<T>): Promise<T> {
	for (const delay of RETRY_DELAYS_MS) {
		const result = await safeAsync(task);
		if (result.succeeded()) return result.unwrap();
		await setTimeout(delay);
	}
	return task();
}
