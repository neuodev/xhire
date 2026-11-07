import { z } from "zod";

import { type ApplicationId, ApplicationIdSchema, InterviewIdSchema } from "@/ids";
import { VoiceSetupSchema } from "@/voice";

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

/**
 * The topic the candidate's page sends the agent their code on, as JSON (CodeSchema): the language
 * and the whole code, after each snapshot and each move to another language.
 */
export const CODE_TOPIC = "xhire-code";

/**
 * The RPC method the agent reads the candidate's editor with, as it is on their screen when the model
 * calls read-solution: the candidate's page answers with JSON (EditorCodeSchema), the code, its
 * language and the lines selected. CODE_TOPIC's snapshots come only once typing stops, so they are
 * what the agent falls back on when the page does not answer.
 */
export const READ_CODE_METHOD = "xhire-read-code";

/**
 * The topic the interviewer highlights lines on, of the candidate's code (HighlightSchema) or of
 * their repository (RepositoryHighlightSchema).
 */
export const HIGHLIGHT_TOPIC = "xhire-highlight";

/**
 * The topic the candidate's page tells the agent what they are looking at in their repository on, as
 * JSON (RepositoryViewSchema), after each pause in moving around it.
 */
export const EDITOR_TOPIC = "xhire-editor";

export const LOCALES = ["ar", "en"] as const;

export type Locale = (typeof LOCALES)[number];

/**
 * One value per language, keyed by locale: `name: { ar: "القاهرة", en: "Cairo" }`, read as
 * `name[locale]`.
 */
export type Localized<T> = Record<Locale, T>;

/**
 * A voice call with a candidate, one of an application's interviews: its prompt sets the rest.
 * The application and the interview's kind name where the call's record goes
 * (applications/<application id>/interviews/<kind>/), and the interview names its room.
 */
function callShape<const T extends string>(task: T) {
	return {
		task: z.literal(task),
		applicationId: ApplicationIdSchema,
		/**
		 * The interview the call holds; its id is the call's LiveKit room, the same each time the
		 * candidate joins (web/src/server/livekit.ts).
		 */
		interviewId: InterviewIdSchema,
		/**
		 * The language the call is held in, from greeting to goodbye: Arabic for every call, as web
		 * sends it (web/src/server/calls.ts, CALL_LOCALE).
		 */
		locale: z.enum(LOCALES),
		/** What the call talks through: DEFAULT_VOICE, unless development's palette picks another. */
		voice: VoiceSetupSchema,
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
	/** The screening interview the candidate was invited to, which the call holds by its plan. */
	z.strictObject(callShape("screening-interview")),
	z.strictObject(callShape("technical-interview")),
]);

export type AgentMetadata = z.infer<typeof AgentMetadataSchema>;

/** What web dispatches our LiveKit agent to do, e.g. `screening-interview`. */
export type AgentTask = AgentMetadata["task"];

/** A voice call with a candidate, about one application, e.g. `screening-interview`. */
export type CallTask = Extract<AgentMetadata, { applicationId: ApplicationId }>["task"];

/** One task's metadata: `TaskMetadata<"screening-interview">` has the interview it holds. */
export type TaskMetadata<T extends AgentTask> = Extract<AgentMetadata, { task: T }>;
