import type { AuthInfo } from "@modelcontextprotocol/server";
import { route } from "@xhire/common";
import { models } from "@xhire/db/worker";
import { createMcpHandler, withMcpAuth } from "mcp-handler";

import { PrincipalSchema } from "@/mcp/principal";
import { listTools, registerTools } from "@/mcp/server";

/**
 * Xhire's MCP server, at /mcp: the endpoint recruiters add to Claude or ChatGPT as a connector.
 * Streamable HTTP, stateless: every request is verified and gets a server holding only the tools
 * its caller may use (src/mcp/server.ts). Our own agents reach D1 directly, not through here.
 */

/**
 * Who is calling, from the access token our OAuth server issued the client (src/oauth/), sent as
 * `Authorization: Bearer xa_…`: the user it acts as. No token, or an unknown or expired one, is a
 * 401 pointing at the protected-resource metadata (route("mcpMetadata")), so the client signs in
 * or refreshes.
 */
async function verify(_request: Request, bearerToken?: string): Promise<AuthInfo | undefined> {
	if (bearerToken === undefined) return undefined;
	const connection = await models.connections.read(bearerToken);
	if (connection === null) return undefined;
	return {
		token: bearerToken,
		clientId: connection.clientId,
		scopes: [],
		extra: { userId: connection.userId },
	};
}

/**
 * Every MCP request, verified first (verify), then answered by a server built for its caller: the
 * principal its token carries, and the tools that principal may use, listed before the server is
 * set up, as listing them can take a read (listTools) and the server is set up synchronously.
 */
const handler = withMcpAuth(
	async (request) => {
		const principal = PrincipalSchema.parse(request.auth?.extra);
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
