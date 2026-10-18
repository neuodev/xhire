import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * A recruiter's sessions with our agent (agent_sessions) and everything said and done in each
 * (agent_events): their messages, the agent's replies and thinking, the tools it called with
 * what they took and gave back, and the recruiter's decisions on the ones that wait for them.
 */

export const AgentSessionSchema = z.strictObject({
	id: z.uuid(),
	orgId: OrgIdSchema,
	/** The recruiter talking to the agent: the session is theirs alone. */
	userId: UserIdSchema,
	/** The job it was opened on; null for one opened on the agent's page. */
	jobId: z.uuid().nullable(),
	/** What the history lists it as; null until the agent names it. */
	title: z.string().min(1).nullable(),
	createdAt: z.number().int(),
	/** The time of its latest event. */
	updatedAt: z.number().int(),
});

export type AgentSession = z.infer<typeof AgentSessionSchema>;

/** A session about to start: what it is opened with. */
export type NewAgentSession = Omit<AgentSession, "title" | "updatedAt">;

/** Which tool call a result or a decision answers: the model's id for it, `toolu_01…`. */
const CallIdSchema = z.string().min(1);

/**
 * One block of a session, by its kind:
 *   user-message       what the recruiter wrote
 *   assistant-message  what the agent wrote back
 *   thinking           the agent reasoning before it acts, with the signature the model needs
 *                      to be handed it back
 *   redacted-thinking  reasoning the model's safety systems encrypted: kept only to hand back
 *   tool-call          a tool the agent called, and the input it gave it
 *   tool-result        what the tool gave back, or the error it failed with
 *   decision           the recruiter approving or refusing a call that waits for them
 */
export const AgentBlockSchema = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("user-message"), text: z.string().min(1) }),
	z.strictObject({ kind: z.literal("assistant-message"), text: z.string().min(1) }),
	z.strictObject({ kind: z.literal("thinking"), text: z.string(), signature: z.string().min(1) }),
	z.strictObject({ kind: z.literal("redacted-thinking"), data: z.string().min(1) }),
	z.strictObject({
		kind: z.literal("tool-call"),
		callId: CallIdSchema,
		/** The tool, by its kebab-case name: publish-job. */
		tool: z.string().min(1),
		input: z.json(),
	}),
	z.strictObject({
		kind: z.literal("tool-result"),
		callId: CallIdSchema,
		output: z.json(),
		/** The tool failed: the output is its error, for the model to read. */
		failed: z.boolean(),
	}),
	z.strictObject({ kind: z.literal("decision"), callId: CallIdSchema, approved: z.boolean() }),
]);

export type AgentBlock = z.infer<typeof AgentBlockSchema>;

/** The kinds of blocks, as agent_events.kind keeps them. */
export const AGENT_BLOCK_KINDS = AgentBlockSchema.options.map((option) => option.shape.kind.value);

export type AgentBlockKind = AgentBlock["kind"];

/** A block in its place in a session. */
export const AgentEventSchema = z.strictObject({
	id: z.uuid(),
	sessionId: z.uuid(),
	/** Its place in the session, from 1. */
	seq: z.number().int().positive(),
	block: AgentBlockSchema,
	createdAt: z.number().int(),
});

export type AgentEvent = z.infer<typeof AgentEventSchema>;
