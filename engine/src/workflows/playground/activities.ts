import { type ActivityOptions, proxyActivities } from "@temporalio/workflow";
import { MEDIA_TASK_QUEUE } from "@xhire/workflows";

import type * as activities from "@/activities";
import type * as video from "@/activities/video";

/**
 * The activities the playground workflow calls, in groups by how long they take and how often they
 * may be tried again: the interview's own for the recordings and the video, with the interview's
 * policies (workflows/application/activities.ts), and the call's row in D1. A failure an activity
 * marks non-retryable (a file the bucket does not hold) ends the attempts at once, whatever the policy.
 */

/** Reading and writing the call's row in D1: minutes at most on a busy worker; a failure is passing. */
const DATABASE: ActivityOptions = {
	startToCloseTimeout: "2 minutes",
	retry: {
		maximumAttempts: 5,
		initialInterval: "1 second",
		backoffCoefficient: 2,
		maximumInterval: "30 seconds",
	},
};

/**
 * Waiting for the call's recordings to finish: each attempt asks LiveKit, in seconds, and throws the
 * retryable RecordingsPending until none is running. The retries are the poll, adding nothing to the
 * run's history. Egress ends with the room and uploads in minutes, so a recording still running after
 * an hour fails the call's video, which the playground shows.
 */
const RECORDINGS: ActivityOptions = {
	startToCloseTimeout: "1 minute",
	scheduleToCloseTimeout: "1 hour",
	// No maximumAttempts: the schedule-to-close timeout ends them.
	retry: {
		initialInterval: "10 seconds",
		backoffCoefficient: 2,
		maximumInterval: "5 minutes",
	},
};

/**
 * Rendering the final video, on the engine-media queue. Each step's time limit is the 15 minutes a
 * container lives; a container that stops mid-step misses its heartbeats, so the step soon runs on
 * another. Each step gives up after 3 hours, even with no engine-media worker to take it, so the
 * playground waits at most:
 *   1 hour for the recordings + 3 hours × 5 steps (plan, slate, segments, audio, compose) = 16 hours
 */
const RENDERING: ActivityOptions = {
	taskQueue: MEDIA_TASK_QUEUE,
	startToCloseTimeout: "15 minutes",
	heartbeatTimeout: "1 minute",
	scheduleToCloseTimeout: "3 hours",
	retry: {
		maximumAttempts: 5,
		initialInterval: "30 seconds",
		backoffCoefficient: 2,
		maximumInterval: "5 minutes",
	},
};

/** Waiting for the call's recordings to end, in its room, named for the call. */
export const { awaitRecordings } = proxyActivities<typeof activities>(RECORDINGS);

/** Building the call's final video, on the engine-media queue. */
export const { planVideo, storeUserSlate, renderSegment, renderAudio, composeVideo } =
	proxyActivities<typeof video>(RENDERING);

/** Reading and writing the call's row, each a passing failure at worst. */
export const {
	readPlaygroundCall,
	markPlaygroundRecorded,
	savePlaygroundVideo,
	failPlaygroundCall,
} = proxyActivities<typeof activities>(DATABASE);
