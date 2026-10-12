/**
 * Where engine workflows run: the engine's worker polls this queue in this namespace, and the
 * client (web) starts workflows on it. Changing a value here changes both ends of the wire.
 */
export const TEMPORAL_NAMESPACE = "default";
export const TASK_QUEUE = "main";
