import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";
import type { UserId } from "@xhire/common";

import { hasEarlyAccess } from "@/auth/access";
import type { Principal } from "@/mcp/principal";
import type { Tool } from "@/mcp/tool";
import { draftingTools, interviewTools } from "@/mcp/tools/agent";
import { recruiterTools } from "@/mcp/tools/recruiter";

/**
 * The whitelist: which tools exist for this caller. The server is built per request from it,
 * so a tool outside the list is not hidden or refused; it does not exist for that caller.
 */
export async function listTools(principal: Principal): Promise<Tool[]> {
	if (principal.kind === "recruiter") return earlyAccessRecruiterTools(principal.userId);
	// Our agent: one entry per task that reaches MCP (MCP_TASKS in @xhire/common).
	const { claims } = principal;
	switch (claims.task) {
		case "job-drafting":
			return draftingTools({ orgId: claims.orgId, jobId: claims.jobId });
		case "screening-interview":
			return interviewTools({
				applicationId: claims.applicationId,
				interviewId: claims.interviewId,
			});
	}
}

/**
 * Until launch, a recruiter without early access has no tools, as the platform is closed to
 * them (see auth/access.ts). Our agent keeps its own: only the job page of a recruiter with
 * early access can start it.
 */
async function earlyAccessRecruiterTools(userId: UserId): Promise<Tool[]> {
	if (!(await hasEarlyAccess(userId))) return [];
	return recruiterTools(userId);
}

export function registerTools(server: McpServer, tools: Tool[]): void {
	for (const tool of tools) tool.register(server);
}
