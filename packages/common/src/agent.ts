import { z } from "zod";

/** The tasks that reach web's MCP server, each with its tools in web/src/mcp/server.ts. */
export const MCP_TASKS = ["job-drafting", "screening-interview"] as const;

/**
 * The agent's LiveKit dispatch name. One generic agent; the task in its metadata sets its
 * goal.
 */
export const AGENT_NAME = "agent";

/**
 * The room data topic the agent publishes on after a tool changed something, so the
 * recruiter's page reloads what it shows (the draft preview) without polling.
 */
export const REFRESH_TOPIC = "xhire-refresh";

/**
 * The other way: the recruiter's page publishes on this topic after the recruiter saved
 * changes themselves, so the agent re-reads them instead of working from a stale copy.
 */
export const CHANGED_TOPIC = "xhire-changed";

/**
 * The topic the interviewer publishes the interview's progress on (InterviewProgress, as JSON)
 * after each question it marks, so the candidate's call shows how far it is without polling.
 */
export const PROGRESS_TOPIC = "xhire-progress";

export const LOCALES = ["ar", "en"] as const;

export type Locale = (typeof LOCALES)[number];

/**
 * One value per language, keyed by locale: `name: { ar: "القاهرة", en: "Cairo" }`, read as
 * `name[locale]`.
 */
export type Localized<T> = Record<Locale, T>;

/**
 * Where the agent reaches our backend: web's MCP server, with a short-lived token that web
 * minted for this one task and that only web can verify.
 */
const McpSchema = z.strictObject({
	url: z.url({ protocol: /^https?$/ }),
	token: z.string().min(1),
});

/** How the agent reaches web's MCP server: its URL and the task's token. */
export type AgentMcp = z.infer<typeof McpSchema>;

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
	};
}

/**
 * The dispatch metadata web attaches to the agent, one variant per task. A new task is a new
 * variant here and its file in agents/src/tasks/.
 */
export const AgentMetadataSchema = z.discriminatedUnion("task", [
	z.strictObject({
		task: z.literal("job-drafting"),
		jobId: z.uuid(),
		/** The recruiter's interface language, which the agent opens the conversation in. */
		locale: z.enum(LOCALES),
		mcp: McpSchema,
	}),
	z.strictObject({
		...callShape("screening-interview"),
		/** The interview the candidate was invited to, which the call holds by its plan. */
		interviewId: z.uuid(),
		/** Web's MCP server, with a token for this interview only: its plan, and marking it. */
		mcp: McpSchema,
	}),
	z.strictObject(callShape("technical-interview")),
]);

export type AgentMetadata = z.infer<typeof AgentMetadataSchema>;

/** What web dispatches our LiveKit agent to do, e.g. `job-drafting`. */
export type AgentTask = AgentMetadata["task"];

/** A voice call with a candidate, about one application, e.g. `screening-interview`. */
export type CallTask = Extract<AgentMetadata, { applicationId: string }>["task"];

/** One task's metadata: `TaskMetadata<"job-drafting">` has the job and the MCP token. */
export type TaskMetadata<T extends AgentTask> = Extract<AgentMetadata, { task: T }>;
