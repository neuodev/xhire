import { OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

import { type Caps, CapsSchema } from "@/schemas/budgets";
import {
	EMPLOYMENT_TYPES,
	JOB_STATUSES,
	type JobDetails,
	SENIORITIES,
	WORKPLACES,
} from "@/schemas/jobs";
import { ChosenLocationSchema, chosenLocation } from "@/schemas/locations";
import { ChosenSkillSchema } from "@/schemas/skills";

/**
 * A recruiter's sessions with our agent (agent_sessions) and everything said and done in each
 * (agent_events): the jobs they bring in, their messages, the agent's replies and thinking, the
 * tools it called with what they took and gave back, and the recruiter's decisions on the ones
 * that wait for them.
 */

export const AgentSessionSchema = z.strictObject({
	id: z.uuid(),
	orgId: OrgIdSchema,
	/** The recruiter talking to the agent: the session is theirs alone. */
	userId: UserIdSchema,
	/** What the history lists it as; null until the agent names it. */
	title: z.string().min(1).nullable(),
	createdAt: z.number().int(),
	/** The time of its latest event. */
	updatedAt: z.number().int(),
});

export type AgentSession = z.infer<typeof AgentSessionSchema>;

/** A session about to start: what it is opened with. */
export type NewAgentSession = Omit<AgentSession, "title" | "updatedAt">;

/**
 * A job as the agent and its page see it at one moment, in no language of its own: its fields,
 * its place and skills as our catalogue keeps them (their names in Arabic and English, a skill's
 * logo), its budget's caps per stage (null where there is none), and its public link once it is
 * open to candidates. A job block keeps one, so the conversation shows the job as it was when
 * the recruiter wrote, labelled in whichever language reads it; the page marks it outdated once
 * the job differs.
 *
 *   { id, status: "draft", role: "Staff Software Engineer", seniority: "lead", …,
 *     location: { id, name: { ar: "مدينة نصر", en: "Nasr City" }, parent: { … } },
 *     skills: [{ id, name: { ar: null, en: "TypeScript" }, iconUrl: "…" }],
 *     budget: { "candidate-analysis": 150, …, "technical-interview": null }, link: null }
 */
export const JobSnapshotSchema = z.strictObject({
	id: z.uuid(),
	status: z.enum(JOB_STATUSES),
	role: z.string().nullable(),
	description: z.string().nullable(),
	seniority: z.enum(SENIORITIES).nullable(),
	employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
	workplace: z.enum(WORKPLACES).nullable(),
	/** Where it is based; null until decided. */
	location: ChosenLocationSchema.nullable(),
	/** Its skills, most important first. */
	skills: z.array(ChosenSkillSchema),
	budget: CapsSchema,
	/** Its public link; null while it is a draft. */
	link: z.url().nullable(),
});

export type JobSnapshot = z.infer<typeof JobSnapshotSchema>;

/** The snapshot of a job, its budget's caps, and its public link (null while a draft). */
export function toJobSnapshot({
	job,
	caps,
	link,
}: {
	job: JobDetails;
	caps: Caps;
	link: string | null;
}): JobSnapshot {
	return {
		id: job.id,
		status: job.status,
		role: job.role,
		description: job.description,
		seniority: job.seniority,
		employmentType: job.employmentType,
		workplace: job.workplace,
		location: job.location === null ? null : chosenLocation(job.location),
		skills: job.skills,
		budget: caps,
		link,
	};
}

/**
 * Why the agent could not go on with a turn:
 *   failed          the model could not answer, or answered with nothing to show
 *   too-many-steps  it took more steps on its own than one message allows
 */
export const AGENT_ERRORS = ["failed", "too-many-steps"] as const;

export type AgentError = (typeof AGENT_ERRORS)[number];

/** Which tool call a result or a decision answers: the model's id for it, `toolu_01…`. */
const CallIdSchema = z.string().min(1);

/**
 * One block of a session, by its kind:
 *   job                the job the recruiter is looking at as they write, as it was then: the
 *                      page shows it as a card linking to it, and the model reads it as what
 *                      "this job" means
 *   user-message       what the recruiter wrote
 *   assistant-message  what the agent wrote back
 *   thinking           the agent reasoning before it acts, with the signature the model needs
 *                      to be handed it back
 *   redacted-thinking  reasoning the model's safety systems encrypted: kept only to hand back
 *   tool-call          a tool the agent called, and the input it gave it
 *   tool-result        what the tool gave back, or the error it failed with, and what only the
 *                      page shows of it
 *   decision           the recruiter approving or refusing a call that waits for them
 *   error              the agent could not go on, and why (AGENT_ERRORS): the page words it in
 *                      the reader's language; the model never sees it
 */
export const AgentBlockSchema = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("job"), job: JobSnapshotSchema }),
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
		/** What the model reads of it: as little as it needs ({ ok: true } for most writes). */
		output: z.json(),
		/**
		 * What only the page reads of it, never the model: the job as the call left it and what
		 * changed in its text, to draw the call. Absent when the page needs nothing more (reads,
		 * failures), and in results kept before there was one.
		 */
		display: z.json().optional(),
		/** The tool failed: the output is its error, for the model to read. */
		failed: z.boolean(),
	}),
	z.strictObject({ kind: z.literal("decision"), callId: CallIdSchema, approved: z.boolean() }),
	z.strictObject({ kind: z.literal("error"), reason: z.enum(AGENT_ERRORS) }),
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
