import { MCP_TASKS, OrgIdSchema, UserIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * Who is calling /mcp, as established by the route's token check. It decides which tools
 * exist for the request (src/mcp/server.ts) and what they may touch.
 */
export const PrincipalSchema = z.discriminatedUnion("kind", [
	/** Our LiveKit agent, holding web's token for one task on one job, for one recruiter. */
	z.strictObject({
		kind: z.literal("agent"),
		task: z.enum(MCP_TASKS),
		orgId: OrgIdSchema,
		userId: UserIdSchema,
		jobId: z.uuid(),
	}),
	/**
	 * A recruiter through an MCP client (Claude, ChatGPT), signed in with Clerk OAuth. Clerk's
	 * OAuth tokens name the user only; the tools resolve which organization they act in.
	 */
	z.strictObject({
		kind: z.literal("recruiter"),
		userId: UserIdSchema,
	}),
]);

export type Principal = z.infer<typeof PrincipalSchema>;
