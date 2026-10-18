import type { AgentSession, JobContext, llm } from "@livekit/agents";
import type { AgentTask, TaskMetadata } from "@xhire/common";

import { drafting } from "@/tasks/drafting";
import { screening } from "@/tasks/screening";
import { technical } from "@/tasks/technical";

/** A task ready to run. */
export type Plan = {
	/** The system prompt. */
	instructions: string;
	/** What the agent says first. */
	opening: string;
	/** Its tools, whatever their arguments: an MCP server's, or our own with zod-typed ones. */
	tools: llm.ToolContextEntry[];
	/**
	 * Context read again before every reply and added to that reply's prompt alone, after the
	 * conversation, wrapped in CONTEXT_TAG (context.ts): e.g. the interview's clock, "6 of 15
	 * minutes used". The task's instructions tell the model what the tag holds.
	 */
	context?: () => string;
	/** Runs once the session has started, e.g. to listen to the room. */
	onStart?: (session: AgentSession) => void;
};

/**
 * What the agent does in a room. A new task is a file here, its entry in TASKS, and its
 * metadata variant in @xhire/common.
 */
export type Task<M> = {
	/** `text` for a chat, `voice` for a call. */
	mode: "text" | "voice";
	prepare(ctx: JobContext, metadata: M): Promise<Plan>;
};

/** Every task, typed with its own metadata. */
type Tasks = { [T in AgentTask]: Task<TaskMetadata<T>> };

/** The tasks by name. */
export const TASKS: Tasks = {
	"job-drafting": drafting,
	"screening-interview": screening,
	"technical-interview": technical,
};

/** Prepares the task the metadata names, keeping the two typed together. */
export function prepareTask<T extends AgentTask>(
	ctx: JobContext,
	metadata: TaskMetadata<T> & { task: T },
): Promise<Plan> {
	const task: Tasks[T] = TASKS[metadata.task];
	return task.prepare(ctx, metadata);
}
