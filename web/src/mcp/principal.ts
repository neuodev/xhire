import { UserIdSchema } from "@xhire/common";
import { z } from "zod";

/**
 * Who is calling /mcp, as established by the route's token check: a recruiter through an MCP
 * client (Claude, ChatGPT). The token names the user only; the tools resolve which company they
 * act in. It decides which tools exist for the request (src/mcp/server.ts).
 */
export const PrincipalSchema = z.strictObject({ userId: UserIdSchema });

export type Principal = z.infer<typeof PrincipalSchema>;
