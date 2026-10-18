import type { Tool as ClaudeTool } from "@anthropic-ai/sdk/resources/messages";
import type { AgentArgs } from "@xhire/workflows";
import { z } from "zod";

/**
 * A tool of our agent's: what it does, in words for the model, the input it takes, as a zod
 * schema the model is shown as JSON Schema, and how it runs. A tool acts as the recruiter, within
 * their organisation only (the session's args), whatever ids the model sends.
 */
export type AgentTool<Input extends z.ZodObject = z.ZodObject, Output = unknown> = {
	/** Kebab-case, as the model calls it: publish-job. */
	name: string;
	description: string;
	input: Input;
	/**
	 * Runs the tool, once the input has passed the schema. `id` is the workflow's, the same on
	 * every attempt of one call, for a tool that makes something to make it once (create-job).
	 * What it returns is the model's to read, as JSON; a ToolError it throws is too.
	 */
	run(context: ToolContext, input: z.infer<Input>): Promise<Output>;
};

/** What a tool runs with: the session it is called in, and the call's own id. */
export type ToolContext = { session: AgentArgs; id: string };

/** Declares a tool, keeping its input's type for `run`, and what it returns for its callers. */
export function tool<Input extends z.ZodObject, Output>(
	definition: AgentTool<Input, Output>,
): AgentTool<Input, Output> {
	return definition;
}

/**
 * A failure the model should read and act on (no such job, a draft that is published), rather
 * than one Temporal should retry: its message is the tool's answer.
 */
export class ToolError extends Error {}

/** A tool as the Messages API takes it: its name, description and input's JSON Schema. */
export function toClaude({ name, description, input }: AgentTool): ClaudeTool {
	const { $schema: _, ...schema } = z.toJSONSchema(input);
	return { name, description, input_schema: { ...schema, type: "object" } };
}
