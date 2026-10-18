import { LOCALES, OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * The workflow that runs one of a recruiter's sessions with our agent: it waits for their
 * messages, asks the model, runs the tools it calls, and keeps every block of the conversation
 * in D1 (agent_events), until the session has been quiet a while. A later message starts a new
 * run of the same session, which carries on from what D1 keeps.
 *
 * It is a finite state machine. Everything outside reaches it with signalWithStart on
 * AGENT_SIGNAL. A message can arrive twice (a retried request), so each carries its own id and
 * the workflow takes it once.
 */
export const AGENT_WORKFLOW = "agent";

/** One workflow per session: agent-0b6f2c9e-…. */
export function agentWorkflowId(sessionId: string): string {
	return `${AGENT_WORKFLOW}-${sessionId}`;
}

/**
 * What a run starts with: the session, and who it is for, checked by web before it starts it.
 * The agent acts within the organisation, as the recruiter, in their language.
 */
export const AgentArgsSchema = z.strictObject({
	sessionId: z.uuid(),
	orgId: OrgIdSchema,
	userId: UserIdSchema,
	locale: z.enum(LOCALES),
});

export type AgentArgs = z.infer<typeof AgentArgsSchema>;

/** The one signal every input travels on. */
export const AGENT_SIGNAL = "agent-input";

/** The longest message a recruiter can send, in characters: about four pages. */
export const MAX_MESSAGE_LENGTH = 10_000;

/**
 * A message the recruiter writes: under an id of its own, the text, and the job they were looking
 * at (null for none). It travels as an input of kind "message" (AgentInputSchema).
 */
export const AgentMessageSchema = z.strictObject({
	id: z.uuid(),
	text: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
	jobId: z.uuid().nullable(),
});

/**
 * What the recruiter sends the session, one kind per input:
 * - message: something they wrote, under an id of its own, so a retried request is taken once,
 *   and the job they were looking at as they wrote it (a draft's page), checked by web to be
 *   their organisation's; null from a page about no job. The session keeps that job as an event
 *   of its own before the message: the page shows it as a card, the model reads it as what
 *   "this job" means.
 * - decision: their answer to a tool call that waits for them (AGENT_CONFIRM_TOOLS).
 */
export const AgentInputSchema = z.discriminatedUnion("kind", [
	AgentMessageSchema.extend({ kind: z.literal("message") }),
	z.strictObject({ kind: z.literal("decision"), callId: z.string().min(1), approved: z.boolean() }),
]);

export type AgentInput = z.infer<typeof AgentInputSchema>;

/**
 * The tools that wait for the recruiter's decision before they run, as they open a job to
 * candidates, stop it, or commit what it may spend. The page shows each such call with a choice
 * to approve or refuse it; the workflow runs it only once approved.
 */
export const AGENT_CONFIRM_TOOLS: readonly string[] = ["publish-job", "close-job", "set-budget"];
