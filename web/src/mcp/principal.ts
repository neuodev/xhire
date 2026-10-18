import { UserIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * Who is calling /mcp, as established by the route's token check: a recruiter through an MCP
 * client (Claude, ChatGPT), signed in with Clerk OAuth. Clerk's OAuth tokens name the user only;
 * the tools resolve which organization they act in. It decides which tools exist for the request
 * (src/mcp/server.ts).
 */
export const PrincipalSchema = z.strictObject({ userId: UserIdSchema });

export type Principal = z.infer<typeof PrincipalSchema>;
