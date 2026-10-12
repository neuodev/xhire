import { z } from "zod";

/**
 * What web dispatches our LiveKit agent to do. Each task has its own prompt and context in
 * agents/src/tasks/, and its own whitelist of MCP tools in web/src/mcp/server.ts.
 */
export const AGENT_TASKS = ["job-drafting"] as const;
export type AgentTask = (typeof AGENT_TASKS)[number];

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

/** The dispatch metadata web attaches to the agent, one variant per task. */
export const AgentMetadataSchema = z.discriminatedUnion("task", [
	z.strictObject({
		task: z.literal("job-drafting"),
		jobId: z.uuid(),
		/** The recruiter's interface language, which the agent opens the conversation in. */
		locale: z.enum(LOCALES),
		mcp: McpSchema,
	}),
]);

export type AgentMetadata = z.infer<typeof AgentMetadataSchema>;
