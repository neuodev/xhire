import type { AuthInfo } from "@modelcontextprotocol/server";
import { route } from "@xhire/common";
import { createMcpHandler, withMcpAuth } from "mcp-handler";

import { PrincipalSchema } from "@/mcp/principal";
import { listTools, registerTools } from "@/mcp/server";

/**
 * Xhire's MCP server, at /mcp: the endpoint recruiters add to Claude or ChatGPT as a connector.
 * Streamable HTTP, stateless: every request is verified and gets a server holding only the tools
 * its caller may use (src/mcp/server.ts). Our own agents reach D1 directly, not through here.
 */

/**
 * Who is calling: no one yet. Every request is a 401 pointing at our protected-resource metadata
 * until our own OAuth server issues the tokens a recruiter's MCP client presents.
 */
async function verify(): Promise<AuthInfo | undefined> {
	return undefined;
}

const handler = withMcpAuth(
	async (request) => {
		const principal = PrincipalSchema.parse(request.auth?.extra);
		// Listed first: which tools a caller has can take a call to Clerk (see listTools), and the
		// server is set up synchronously.
		const tools = await listTools(principal);
		const mcp = createMcpHandler((server) => registerTools(server, tools), {
			serverInfo: { name: "xhire", version: "0.1.0" },
		});
		return mcp(request);
	},
	verify,
	{ required: true, resourceMetadataPath: route("mcpMetadata") },
);

export { handler as DELETE, handler as GET, handler as POST };
