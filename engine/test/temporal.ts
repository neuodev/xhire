import type { WorkflowHandle } from "@temporalio/client";

/** How often, and how many times, a run is looked at: 10 seconds in all. */
const POLL_MS = 20;
const POLLS = 500;

/** A run, as far as these helpers read it. */
type RunHandle = Pick<WorkflowHandle, "fetchHistory">;

/**
 * Whether a run has neither a workflow task nor an activity under way, each scheduled event against those
 * that close it:
 *   task scheduled 3, completed 3; activity scheduled 2, completed 2 → true
 *   task scheduled 4, completed 3                                    → false
 */
async function isSettled(handle: RunHandle): Promise<boolean> {
	const { events } = await handle.fetchHistory();
	const count = (has: (event: NonNullable<typeof events>[number]) => unknown) =>
		events?.filter(has).length;
	const tasksScheduled = count((event) => event.workflowTaskScheduledEventAttributes);
	const tasksClosed = count(
		(event) =>
			event.workflowTaskCompletedEventAttributes ||
			event.workflowTaskFailedEventAttributes ||
			event.workflowTaskTimedOutEventAttributes,
	);
	const activitiesScheduled = count((event) => event.activityTaskScheduledEventAttributes);
	const activitiesClosed = count(
		(event) =>
			event.activityTaskCompletedEventAttributes ||
			event.activityTaskFailedEventAttributes ||
			event.activityTaskTimedOutEventAttributes,
	);
	return tasksScheduled === tasksClosed && activitiesScheduled === activitiesClosed;
}

/**
 * Waits until a run has nothing in flight: a run with nothing more to do, as a test about to assert that
 * something did not happen needs, and one ended with work under way keeps the time-skipping test server
 * from skipping time for every later test.
 */
export async function waitUntilSettled(handle: RunHandle): Promise<void> {
	for (let poll = 0; poll < POLLS; poll++) {
		const settled = await isSettled(handle);
		if (settled) return;
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	}
	throw new Error("the run never came to rest");
}
