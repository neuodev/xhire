/**
 * Calls MCP tools as a client does: the tools registered on a real McpServer, the SDK's own,
 * which a test talks to over its in-memory transport in JSON-RPC, so a call runs through
 * defineTool (src/mcp/tool.ts) and the server's own parsing, as /mcp runs it:
 *
 *   const call = await connect(applicantTools(userId));
 *   const answer = await call("list-applicants", { jobId });
 *   answer → { failed: false, text: '{"total":1,…}' }
 */
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import type { Tool } from "@/mcp/tool";

/** The protocol revision the test client speaks: one every server of this SDK takes. */
const PROTOCOL_VERSION = "2025-06-18";

/** The id of the client's first request, initialize; each call after it takes the next. */
const FIRST_ID = 1;

/** A JSON-RPC answer to one of the client's requests, read for its id. */
const AnswerSchema = z.looseObject({ id: z.number() });

/** What a tool call answers: its text, and whether the tool failed (isError). */
const CallResultSchema = z.looseObject({
	result: z.looseObject({
		content: z.array(z.looseObject({ type: z.literal("text"), text: z.string() })),
		isError: z.boolean().optional(),
	}),
});

/** What a call gave back: the tool's text, its JSON or its error, and whether it failed. */
export type Answer = { failed: boolean; text: string };

/**
 * A client connected to a server holding these tools, initialized, and a function calling one
 * by name with its arguments, as the model sends them.
 */
export async function connect(
	tools: readonly Tool[],
): Promise<(name: string, args: unknown) => Promise<Answer>> {
	const server = new McpServer({ name: "xhire", version: "0.0.0" });
	tools.forEach((tool) => {
		tool.register(server);
	});
	const [client, transport] = InMemoryTransport.createLinkedPair();

	/** The requests waiting on their answers, by id; each resolved when its answer comes. */
	const waitingById = new Map<number, (answer: unknown) => void>();
	client.onmessage = (message) => {
		const answer = AnswerSchema.safeParse(message);
		if (!answer.success) return;
		waitingById.get(answer.data.id)?.(message);
		waitingById.delete(answer.data.id);
	};
	await server.connect(transport);
	await client.start();

	/** The id the next request takes: 1 for initialize, 2 for the first call, … */
	let next = FIRST_ID;

	/** Sends a request and waits for its answer. */
	const request = (method: string, params: Record<string, unknown>) => {
		const id = next;
		next += 1;
		const answered = new Promise<unknown>((resolve) => waitingById.set(id, resolve));
		return client.send({ jsonrpc: "2.0", id, method, params }).then(() => answered);
	};

	await request("initialize", {
		protocolVersion: PROTOCOL_VERSION,
		capabilities: {},
		clientInfo: { name: "test", version: "0.0.0" },
	});
	await client.send({ jsonrpc: "2.0", method: "notifications/initialized" });

	return async (name, args) => {
		const answer = CallResultSchema.parse(await request("tools/call", { name, arguments: args }));
		const text = answer.result.content.map((block) => block.text).join("");
		return { failed: answer.result.isError === true, text };
	};
}
