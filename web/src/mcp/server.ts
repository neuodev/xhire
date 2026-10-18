import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";

import { hasEarlyAccess } from "@/auth/access";
import type { Principal } from "@/mcp/principal";
import type { Tool } from "@/mcp/tool";
import { recruiterTools } from "@/mcp/tools/recruiter";

/**
 * The whitelist: which tools exist for this caller. The server is built per request from it,
 * so a tool outside the list is not hidden or refused; it does not exist for that caller.
 * Until launch, a recruiter without early access has none, as the platform is closed to them
 * (see auth/access.ts).
 */
export async function listTools({ userId }: Principal): Promise<Tool[]> {
	if (!(await hasEarlyAccess(userId))) return [];
	return recruiterTools(userId);
}

export function registerTools(server: McpServer, tools: Tool[]): void {
	for (const tool of tools) tool.register(server);
}
