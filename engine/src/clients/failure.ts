import { ApplicationFailure } from "@temporalio/activity";

/**
 * Statuses that mean the request itself is wrong (bad input, bad token, nothing there):
 * sending it again changes nothing, so Temporal must not retry. Anything else (a timeout,
 * 429, a 5xx) is passing, and the activity's retry policy sends it again.
 */
const PERMANENT_STATUSES = new Set([400, 401, 402, 403, 404, 422]);

/**
 * Turns a failed response into the error the activity throws: non-retryable for a
 * permanent status, typed `type` (e.g. "ClefRequestRejected"); a plain, retryable Error
 * otherwise. `detail` is the response body, for the message.
 */
export function failure({
	service,
	type,
	status,
	detail,
}: {
	service: string;
	type: string;
	status: number;
	detail: string;
}): Error {
	const message = `${service} answered HTTP ${status}: ${detail.slice(0, 500)}`;
	if (PERMANENT_STATUSES.has(status)) return ApplicationFailure.nonRetryable(message, type);
	return new Error(message);
}
