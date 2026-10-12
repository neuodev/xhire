import type { AgentMetadata, AgentTask } from "@xhire/common";

import type { Mcp } from "@/mcp";
import { drafting } from "@/tasks/drafting";

/**
 * What the agent does in a room is set by its dispatch metadata: the task picks the
 * instructions here, and web's MCP server picks the tools for the same task.
 */
export type Task = {
	/** Loads the task's context through MCP and renders the instructions from it. */
	prepare(mcp: Mcp, metadata: AgentMetadata): Promise<{ instructions: string; opening: string }>;
};

export const TASKS: Record<AgentTask, Task> = {
	"job-drafting": drafting,
};
