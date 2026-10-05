// Where engine workflows run. The engine's worker polls this queue; web and the MCP server
// start workflows on it.
export const TEMPORAL_NAMESPACE = "default";
export const TASK_QUEUE = "main";
