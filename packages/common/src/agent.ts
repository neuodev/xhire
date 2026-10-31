import { z } from "zod";

/**
 * The agent's LiveKit dispatch name. One generic agent; the task in its metadata sets its
 * goal.
 */
export const AGENT_NAME = "agent";

/**
 * The topic the interviewer tells the candidate's call how the interview goes on
 * (InterviewUpdate, as JSON): its progress after each question it marks, and its end, so the
 * call shows how far it is without polling.
 */
export const INTERVIEW_TOPIC = "xhire-interview";

export const LOCALES = ["ar", "en"] as const;

export type Locale = (typeof LOCALES)[number];

/**
 * One value per language, keyed by locale: `name: { ar: "القاهرة", en: "Cairo" }`, read as
 * `name[locale]`.
 */
export type Localized<T> = Record<Locale, T>;

/**
 * A voice call with a candidate about one application: its prompt sets the rest. The
 * application names where the call's recordings go (recordings/<application id>/…).
 */
function callShape<const T extends string>(task: T) {
	return {
		task: z.literal(task),
		applicationId: z.uuid(),
		/** The candidate's interface language, which the agent greets them in. */
		locale: z.enum(LOCALES),
		/**
		 * The candidate's first name, from their Clerk account, which the agent takes as a first
		 * hint at the gender Arabic addresses them in; null when their account has none.
		 */
		candidate: z.strictObject({ name: z.string().min(1).nullable() }),
	};
}

/**
 * The dispatch metadata web attaches to the agent, one variant per task. A new task is a new
 * variant here and its file in agents/src/tasks/. Only web can dispatch the agent (the room's
 * token is signed with LiveKit's secret), so what the metadata names is what the agent may touch.
 */
export const AgentMetadataSchema = z.discriminatedUnion("task", [
	z.strictObject({
		...callShape("screening-interview"),
		/** The interview the candidate was invited to, which the call holds by its plan. */
		interviewId: z.uuid(),
	}),
	z.strictObject(callShape("technical-interview")),
]);

export type AgentMetadata = z.infer<typeof AgentMetadataSchema>;

/** What web dispatches our LiveKit agent to do, e.g. `screening-interview`. */
export type AgentTask = AgentMetadata["task"];

/** A voice call with a candidate, about one application, e.g. `screening-interview`. */
export type CallTask = Extract<AgentMetadata, { applicationId: string }>["task"];

/** One task's metadata: `TaskMetadata<"screening-interview">` has the interview it holds. */
export type TaskMetadata<T extends AgentTask> = Extract<AgentMetadata, { task: T }>;
