import { defineSignal } from "@temporalio/workflow";
import { AGENT_SIGNAL } from "@xhire/workflows";

/**
 * The one signal the recruiter's inputs reach a session's run on (@xhire/workflows, agent.ts).
 * Its input is unknown until the handler checks it against AgentInputSchema: a newer web may
 * send what this build does not know.
 */
export const agentSignal = defineSignal<[unknown]>(AGENT_SIGNAL);
