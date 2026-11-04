/**
 * The media worker: a Temporal worker running only the activities that render video, on a larger
 * container than the engine's. It runs from the engine's image, with no workflows.
 *
 * In production the Worker Controller notices a backlog on the media queue and asks the containers
 * Worker (containers/) to start a container running this file.
 */
import { MEDIA_TASK_QUEUE } from "@xhire/workflows";

import * as activities from "@/activities/video";
import { runWorker } from "@/runner";
import { MEDIA_DEPLOYMENT_NAME } from "@/version";

/** The activities one container runs at once: ffmpeg takes all of its CPU. */
const MAX_RENDERS = 1;

await runWorker({
	deployment: MEDIA_DEPLOYMENT_NAME,
	taskQueue: MEDIA_TASK_QUEUE,
	activities,
	maxConcurrentActivityTaskExecutions: MAX_RENDERS,
});
