/**
 * The agent's tasks, one per call it can be dispatched to, by the task its metadata names
 * (@xhire/common, AgentMetadataSchema): an interview's screening or technical call, or the admin's
 * playground test call. main.ts prepares the one named, and runs the call on its plan.
 */
import type { AgentSession, JobContext, llm } from "@livekit/agents";
import type { AgentTask, TaskMetadata } from "@xhire/common";

import { playground } from "@/tasks/playground";
import { screening } from "@/tasks/screening";
import { technical } from "@/tasks/technical";

/** A task ready to run. */
export type Plan = {
	/** The system prompt. */
	instructions: string;
	/** The prompt of OpenAI Live's backend model, for a task with tools (tasks/live.ts). */
	backend?: string;
	/** What the agent says first. */
	opening: string;
	/** Its tools, each with its own zod-typed arguments. */
	tools: llm.ToolContextEntry[];
	/**
	 * Context read again before every reply and added to that reply's prompt alone, after the
	 * conversation, wrapped in CONTEXT_TAG (context.ts): e.g. the interview's clock, "6 of 15
	 * minutes used". The task's instructions tell the model what the tag holds.
	 */
	readContext?: () => string;
	/** Runs once the session has started, e.g. to listen to the room. */
	onStart?: (session: AgentSession) => void;
};

/**
 * What the agent does in a room: a voice call. A new task is a file here, its entry in TASKS, and
 * its metadata variant in @xhire/common.
 */
export type Task<M> = {
	prepare(ctx: JobContext, metadata: M): Promise<Plan>;
};

/** Every task, typed with its own metadata. */
type Tasks = { [T in AgentTask]: Task<TaskMetadata<T>> };

/** The tasks by name. */
export const TASKS: Tasks = {
	"screening-interview": screening,
	"technical-interview": technical,
	"playground-call": playground,
};

/**
 * Prepares the task the metadata names, keeping the two typed together:
 *   { task: "playground-call", callId: "5d1c…", … } → the playground's plan, with end-call
 */
export function prepareTask<T extends AgentTask>(
	ctx: JobContext,
	metadata: TaskMetadata<T> & { task: T },
): Promise<Plan> {
	const task: Tasks[T] = TASKS[metadata.task];
	return task.prepare(ctx, metadata);
}
