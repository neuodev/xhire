/**
 * Which MCP tools a caller has, and how they join the server built for their request
 * (app/mcp/route.ts): a recruiter's tools for their jobs (tools/recruiter.ts) and their jobs'
 * applicants (tools/applicants.ts).
 */
import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";

import type { Principal } from "@/mcp/principal";
import type { Tool } from "@/mcp/tool";
import { applicantTools } from "@/mcp/tools/applicants";
import { recruiterTools } from "@/mcp/tools/recruiter";

/**
 * The whitelist: which tools exist for this caller. The server is built per request from it,
 * so a tool outside the list is not hidden or refused; it does not exist for that caller. Early
 * access, which is each company's, is checked where a tool picks its company (organizations.ts).
 */
export async function listTools({ userId }: Principal): Promise<Tool[]> {
	return [...recruiterTools(userId), ...applicantTools(userId)];
}

/** Registers each tool on the request's server, for its client to list and call. */
export function registerTools(server: McpServer, tools: Tool[]): void {
	tools.forEach((tool) => {
		tool.register(server);
	});
}
