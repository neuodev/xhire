/** A block of a Claude message, as a test writes it. */
type Block =
	| { type: "text"; text: string }
	| { type: "thinking"; thinking: string; signature: string }
	| { type: "tool_use"; id: string; name: string; input: object };

/** A Claude message, as a test writes it: its blocks, why it stopped, and the tokens it took. */
export type Answer = {
	content: Block[];
	stop_reason: "end_turn" | "tool_use" | "max_tokens";
	usage: {
		input_tokens: number;
		output_tokens: number;
		cache_creation_input_tokens: number | null;
		cache_read_input_tokens: number | null;
	};
};

/**
 * The message as the Messages API streams it, for a test's fetch to answer with: server-sent
 * events, each block started, written in one piece (`pieces` splits a text block's), and stopped.
 */
export function streamedAnswer(answer: Answer, pieces: Record<number, string[]> = {}): Response {
	const events = [
		{
			type: "message_start",
			message: {
				id: "msg_1",
				type: "message",
				role: "assistant",
				model: "claude-sonnet-5-5",
				content: [],
				stop_reason: null,
				stop_sequence: null,
				usage: { ...answer.usage, output_tokens: 1 },
			},
		},
		...answer.content.flatMap((block, index) => [
			{ type: "content_block_start", index, content_block: emptied(block) },
			...deltasOf(block, pieces[index]).map((delta) => ({
				type: "content_block_delta",
				index,
				delta,
			})),
			{ type: "content_block_stop", index },
		]),
		{
			type: "message_delta",
			delta: { stop_reason: answer.stop_reason, stop_sequence: null },
			usage: { output_tokens: answer.usage.output_tokens },
		},
		{ type: "message_stop" },
	];
	const body = events
		.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
		.join("");
	return new Response(body, { headers: { "content-type": "text/event-stream" } });
}

/** The block as it starts, before any of it is written. */
function emptied(block: Block): Block {
	if (block.type === "text") return { type: "text", text: "" };
	if (block.type === "thinking") return { type: "thinking", thinking: "", signature: "" };
	return { ...block, input: {} };
}

/** What writes the block, in its pieces when a text block is given some. */
function deltasOf(block: Block, pieces: string[] | undefined): object[] {
	if (block.type === "text")
		return (pieces ?? [block.text]).map((text) => ({ type: "text_delta", text }));
	if (block.type === "thinking")
		return [
			{ type: "thinking_delta", thinking: block.thinking },
			{ type: "signature_delta", signature: block.signature },
		];
	return [{ type: "input_json_delta", partial_json: JSON.stringify(block.input) }];
}
