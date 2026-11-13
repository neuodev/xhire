/**
 * Where engine workflows run: the engine's workers poll these queues in this namespace, and the
 * client (web) starts workflows on the main one. Changing a value here changes both ends of the wire.
 */

/** The namespace every workflow runs in. */
export const TEMPORAL_NAMESPACE = "default";

/** The queue of every workflow, and of every activity but the video ones. */
export const TASK_QUEUE = "main";

/**
 * The media queue: the video activities, so their larger workers (the engine-media deployment's)
 * run nothing else.
 */
export const MEDIA_TASK_QUEUE = "media";
