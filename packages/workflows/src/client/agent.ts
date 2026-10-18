import {
	AGENT_SIGNAL,
	AGENT_WORKFLOW,
	type AgentArgs,
	AgentArgsSchema,
	type AgentInput,
	AgentInputSchema,
	agentWorkflowId,
} from "@/agent";
import type { SignalResult, Temporal } from "@/client/temporal";

/**
 * The agent workflow, as web drives it:
 *
 *   await workflows.agent.send(args, { kind: "message", id, text: "Publish Staff Engineer" });
 */
export class AgentWorkflow {
	constructor(private readonly temporal: Temporal) {}

	/**
	 * Hands the session the recruiter's input, starting its run when none is open. Safe to send
	 * again: the workflow takes a message once, by its id, and ignores a decision that changes
	 * nothing.
	 */
	async send(args: AgentArgs, input: AgentInput): Promise<SignalResult> {
		const parsed = AgentArgsSchema.parse(args);
		return this.temporal.signalWithStart({
			type: AGENT_WORKFLOW,
			id: agentWorkflowId(parsed.sessionId),
			args: [parsed],
			signal: AGENT_SIGNAL,
			input: AgentInputSchema.parse(input),
		});
	}
}
