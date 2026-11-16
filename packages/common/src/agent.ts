import { z } from "zod";

import { DeploymentSchema } from "@/hosts";
import {
	type ApplicationId,
	ApplicationIdSchema,
	InterviewIdSchema,
	LiveKitRoomIdSchema,
	PlaygroundCallIdSchema,
	VoiceAgentContainerIdSchema,
} from "@/ids";
import { VoiceSetupSchema } from "@/voice";

/**
 * The agent's LiveKit dispatch name. One generic agent; the task in its metadata sets its
 * goal.
 */
export const AGENT_NAME = "agent";

/**
 * How many calls one voice agent container holds at once (containers/src/voice/pool.ts seats them; the agent
 * reports itself full at this many, agents/src/seat.ts). Each call runs in a process of its own,
 * with its VAD and turn detector, so this is what one container's CPU and memory take: to measure.
 *   3 calls → the 4th room seats on a new container
 */
export const CALLS_PER_CONTAINER = 3;

/**
 * Where web asks the containers Worker's VoiceAgentSeats entrypoint for a call's voice agent, on
 * its host (hosts().containers): https://containers.xhire.net/voice-agents/assign. Web reaches it
 * over a service binding, which ignores the host, but the entrypoint answers this path alone.
 */
export const VOICE_AGENT_ASSIGN_PATH = "/voice-agents/assign";

/**
 * What web asks the containers Worker's VoiceAgentSeats entrypoint (containers/src/voice/seats.ts):
 * a voice agent for the call held in `room`.
 *   { "room": "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c" }
 */
export const VoiceAgentRequestSchema = z.strictObject({ room: LiveKitRoomIdSchema });

/**
 * Its answer, once the container's agent is registered with LiveKit: the container the call is
 * seated on, which its dispatch names (AgentMetadata.container).
 *   { "container": "voice-agent-0" }
 */
export const VoiceAgentAnswerSchema = z.strictObject({ container: VoiceAgentContainerIdSchema });

/**
 * The topic the interviewer tells the candidate's call how the interview goes on
 * (InterviewUpdate, as JSON): its progress after each question it marks, and its end, so the
 * call shows how far it is without polling.
 */
export const INTERVIEW_TOPIC = "xhire-interview";

/**
 * The topic the candidate's page streams their editor to the agent on, as JSON (EditorCodeSchema):
 * the whole code, its language, the lines selected and its version, as they type, and again when
 * an agent joins. The agent keeps the latest in memory and gives it to the model before each reply.
 */
export const CODE_TOPIC = "xhire-code";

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
		/**
		 * The deployment the call is for, the one whose page dispatched it (main or preview): it
		 * decides the database and bucket the agent reads and writes, and the workflows it reaches.
		 */
		deployment: DeploymentSchema,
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
		/** What the call talks through: DEFAULT_SETUP, unless development's voice dialog picks another. */
		voice: VoiceSetupSchema,
		/**
		 * The voice agent container the call is seated on (containers/src/voice/pool.ts), which alone
		 * takes its job: "voice-agent-0". Null when no container was woken for it, in development,
		 * where the agent runs on this machine and takes every call.
		 */
		container: VoiceAgentContainerIdSchema.nullable(),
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
	/**
	 * A test call from the admin's playground (/admin/playground/call): a short system check with a
	 * member of our team, recorded and rendered as an interview's call is, about no application.
	 */
	z.strictObject({
		task: z.literal("playground-call"),
		/** The deployment the test call is for (see callShape). */
		deployment: DeploymentSchema,
		/** The test call; its id is the call's LiveKit room, and names its folder in the bucket. */
		callId: PlaygroundCallIdSchema,
		/** The language the call is held in, as the tester picks it. */
		locale: z.enum(LOCALES),
		/** What the call talks through, as the tester picks it: any setup, in every environment. */
		voice: VoiceSetupSchema,
		/** The voice agent container the call is seated on; null in development (see callShape). */
		container: VoiceAgentContainerIdSchema.nullable(),
		/** The tester's first name, from their Clerk account; null when their account has none. */
		caller: z.strictObject({ name: z.string().min(1).nullable() }),
	}),
]);

export type AgentMetadata = z.infer<typeof AgentMetadataSchema>;

/** What web dispatches our LiveKit agent to do, e.g. `screening-interview`. */
export type AgentTask = AgentMetadata["task"];

/** A voice call with a candidate, about one application, e.g. `screening-interview`. */
export type CallTask = Extract<AgentMetadata, { applicationId: ApplicationId }>["task"];

/** One task's metadata: `TaskMetadata<"screening-interview">` has the interview it holds. */
export type TaskMetadata<T extends AgentTask> = Extract<AgentMetadata, { task: T }>;
