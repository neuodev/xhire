import type { McpServer, StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type { z } from "zod";

/**
 * One MCP tool, defined with a zod input and a plain function returning data. The typed
 * definition stays inside defineTool; what leaves is a registration closure, so tools with
 * different inputs share one list.
 */
export type Tool = {
	name: string;
	register(server: McpServer): void;
};

type Definition<Input extends z.ZodObject> = {
	name: string;
	description: string;
	input: Input;
	/**
	 * Read-only tools change nothing; clients may call them without confirming, and our agent
	 * does not refresh the recruiter's page after them.
	 */
	readOnly: boolean;
	/** Hard to undo, e.g. publishing a job to candidates: clients ask the user first. */
	destructive?: boolean;
	run(args: z.infer<Input>): Promise<unknown>;
};

export function defineTool<Input extends z.ZodObject>(definition: Definition<Input>): Tool {
	// The SDK's own schema type: its generics cannot follow a generic zod schema, so it sees
	// the schema as a plain standard schema, and the arguments are parsed with zod again below
	// to get them back fully typed.
	const inputSchema: StandardSchemaWithJSON = definition.input;

	return {
		name: definition.name,
		register(server) {
			server.registerTool(
				definition.name,
				{
					description: definition.description,
					inputSchema,
					annotations: {
						readOnlyHint: definition.readOnly,
						destructiveHint: definition.destructive === true,
					},
				},
				async (args) => {
					const result = await definition.run(definition.input.parse(args));
					return { content: [{ type: "text", text: JSON.stringify(result) }] };
				},
			);
		},
	};
}
