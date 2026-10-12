import { llm } from "@livekit/agents";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { AgentMetadata } from "@xhire/common";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";

/**
 * The agent's backend: web's MCP server, reached with the token web minted for this task.
 * Web decides which tools exist for the token (web/src/mcp/server.ts); the agent offers the
 * model exactly those.
 */
export type Mcp = {
	/** The server's tools, ready for an Agent. */
	tools: llm.FunctionTool[];
	/** Calls a tool directly, outside the model, e.g. to load context before the conversation. */
	call(name: string, args?: Record<string, unknown>): Promise<string>;
	close(): Promise<void>;
};

/**
 * A tool's input schema, which agents-js takes in its raw JSON Schema form. The MCP SDK types
 * it more loosely than JSONSchema7 does; the MCP server validates the arguments itself, so
 * checking for a JSON object is enough here.
 */
const InputSchema = z.custom<JSONSchema7>(
	(value) => typeof value === "object" && value !== null && !Array.isArray(value),
	"A tool's input schema must be a JSON object",
);

export async function connectMcp(
	{ url, token }: AgentMetadata["mcp"],
	// Called after a tool that changed something, e.g. to refresh the recruiter's page.
	onWrite: () => Promise<void>,
): Promise<Mcp> {
	const client = new Client({ name: "xhire-agent", version: "0.1.0" });
	await client.connect(
		new StreamableHTTPClientTransport(new URL(url), { authProvider: { token: async () => token } }),
	);

	async function call(name: string, args: Record<string, unknown> = {}): Promise<string> {
		const result = await client.callTool({ name, arguments: args });
		const text = result.content
			.flatMap((part) => (part.type === "text" ? [part.text] : []))
			.join("\n");
		if (result.isError === true) throw new Error(text);
		return text;
	}

	const { tools } = await client.listTools();
	return {
		tools: tools.map((tool) =>
			llm.tool({
				name: tool.name,
				description: tool.description ?? tool.name,
				parameters: InputSchema.parse(tool.inputSchema),
				execute: async (args) => {
					const result = await call(tool.name, args);
					if (tool.annotations?.readOnlyHint !== true) await onWrite();
					return result;
				},
			}),
		),
		call,
		close: () => client.close(),
	};
}
