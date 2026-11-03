import {
	EventIdSchema,
	JobIdSchema,
	LOCALES,
	OrgIdSchema,
	type SessionId,
	SessionIdSchema,
	UserIdSchema,
} from "@xhire/common";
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
export function agentWorkflowId(sessionId: SessionId): string {
	return `${AGENT_WORKFLOW}-${sessionId}`;
}

/**
 * What a run starts with: the session, and who it is for, checked by web before it starts it.
 * The agent acts within the organisation, as the recruiter, in their language.
 */
export const AgentArgsSchema = z.strictObject({
	sessionId: SessionIdSchema,
	orgId: OrgIdSchema,
	userId: UserIdSchema,
	locale: z.enum(LOCALES),
});

export type AgentArgs = z.infer<typeof AgentArgsSchema>;

/** The one signal every input travels on. */
export const AGENT_SIGNAL = "agent-input";

/** The longest message a recruiter can send, in characters: about four pages. */
export const MAX_MESSAGE_LENGTH = 10_000;

/** The longest page path a message carries, in characters: ours are well under 100. */
export const MAX_PATH_LENGTH = 300;

/**
 * The page the recruiter was on as they wrote: its path, and the job it is about, if any (a job's
 * page, its tabs, its applicants), checked by web to be their organisation's. The model reads it
 * as where they are, so "this job" and "here" mean something; nothing of it shows in the chat.
 *   { path: "/r/jobs/d20d…/assessment", jobId: "d20d…" };  { path: "/r/billing", jobId: null }
 */
export const AgentPageSchema = z.strictObject({
	path: z.string().startsWith("/").max(MAX_PATH_LENGTH),
	jobId: JobIdSchema.nullable(),
});

export type AgentPage = z.infer<typeof AgentPageSchema>;

/**
 * A message the recruiter writes: under an id of its own, the text, and the page they wrote it
 * on. It travels as an input of kind "message" (AgentInputSchema).
 */
export const AgentMessageSchema = z.strictObject({
	id: EventIdSchema,
	text: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
	page: AgentPageSchema,
});

/**
 * What the recruiter sends the session, one kind per input:
 * - message: something they wrote, under an id of its own, so a retried request is taken once,
 *   and the page they wrote it on (AgentPageSchema). The session keeps that page with the
 *   message, in a few words (the path, and the job's id, title and status), which the model
 *   reads before it; the chat shows none of it.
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
