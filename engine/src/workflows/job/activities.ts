import { proxyActivities } from "@temporalio/workflow";

import type * as activities from "@/activities";

/** The activities the job workflow calls, by how long they take and how often they may be retried. */

/**
 * Reading D1: a failure is passing, and an unknown job ends the attempts at once. Minutes, not
 * seconds, as a job with many applications may take a while to read on a busy production worker.
 */
export const { readJobDbState } = proxyActivities<typeof activities>({
	startToCloseTimeout: "2 minutes",
	retry: {
		maximumAttempts: 5,
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "30 seconds",
	},
});

/**
 * Signalling a batch of applications, and deciding a round. Tried again without end while the server
 * or D1 is away: a signal the server accepted is safe, so sending until it is accepted is all the
 * reliability this needs, and a round repeated decides afresh and changes nothing. An unknown job ends
 * the attempts at once.
 */
export const { signalApplications, advanceApplications, decideNextRound } = proxyActivities<
	typeof activities
>({
	startToCloseTimeout: "1 minute",
	// No maximumAttempts: Temporal tries again without limit.
	retry: {
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "1 minute",
	},
});
