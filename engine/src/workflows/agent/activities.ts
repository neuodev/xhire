import { type ActivityOptions, proxyActivities } from "@temporalio/workflow";

import type * as activities from "@/activities";

/**
 * The activities the agent workflow calls, in groups by how long they take and how often they
 * may be tried again. A recruiter is waiting on each, so none is retried for long: a failure
 * that outlasts its attempts ends the turn with a word to the recruiter instead.
 */

/** Reading and writing D1: minutes at most on a busy production worker; a failure is passing. */
const DATABASE: ActivityOptions = {
	startToCloseTimeout: "2 minutes",
	retry: {
		maximumAttempts: 5,
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "10 seconds",
	},
};

/**
 * Asking the model for a turn: seconds usually, a couple of minutes when it thinks hard and
 * writes a long description. An overloaded API is worth two more tries.
 */
const THINKING: ActivityOptions = {
	startToCloseTimeout: "4 minutes",
	retry: {
		maximumAttempts: 3,
		initialInterval: "2 seconds",
		backoffCoefficient: 2,
		maximumInterval: "10 seconds",
	},
};

/** Running a tool: D1, and Clerk for applicants' names; seconds. */
const TOOLS: ActivityOptions = {
	startToCloseTimeout: "1 minute",
	retry: {
		maximumAttempts: 3,
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "10 seconds",
	},
};

export const { openAgentSession, saveAgentEvents, nameAgentSession, viewPage, recordUsage } =
	proxyActivities<typeof activities>(DATABASE);

export const { askAgent } = proxyActivities<typeof activities>(THINKING);

export const { runAgentTool } = proxyActivities<typeof activities>(TOOLS);
