/**
 * Requests tried again: a service may refuse one now and then (LeetCode answers an nginx 404 to a
 * query that works a moment later), and that passes within seconds.
 */
import { type RetryPolicy, safe } from "@xhire/common";

/**
 * Five attempts in all, waiting 2 s after the first failure and twice as long after each next one:
 *   fails 4 times → waits of 2, 4, 8 and 16 s, then the 5th attempt, whose failure is thrown
 */
const RETRY_POLICY: RetryPolicy = {
	maximumAttempts: 5,
	initialInterval: "2s",
	backoffCoefficient: 2,
	maximumInterval: "16s",
};

/**
 * Runs the task until it succeeds, as RETRY_POLICY says; throws its last failure:
 *   await retry(() => leetcode.readQuestion("two-sum")) → the question, on its first success
 */
export function retry<T>(task: () => Promise<T>): Promise<T> {
	return safe(task, RETRY_POLICY).unwrap();
}
