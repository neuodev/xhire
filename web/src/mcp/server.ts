import "server-only";

import type { McpServer } from "@modelcontextprotocol/server";

import type { Principal } from "@/mcp/principal";
import type { Tool } from "@/mcp/tool";
import { draftingTools } from "@/mcp/tools/agent";
import { recruiterTools } from "@/mcp/tools/recruiter";

// The whitelist: which tools exist for this caller. The server is built per request from it,
// so a tool outside the list is not hidden or refused; it does not exist for that caller.
function listTools(principal: Principal): Tool[] {
	if (principal.kind === "recruiter") return recruiterTools(principal.userId);
	// Our agent: one entry per task (AGENT_TASKS in @xhire/common).
	switch (principal.task) {
		case "job-drafting":
			return draftingTools({ orgId: principal.orgId, jobId: principal.jobId });
	}
}

export function registerTools(server: McpServer, principal: Principal): void {
	for (const tool of listTools(principal)) tool.register(server);
}
