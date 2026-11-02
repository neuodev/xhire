import type Anthropic from "@anthropic-ai/sdk";
import type { llm } from "@livekit/agents";
import * as anthropic from "@livekit/agents-plugin-anthropic";

import { CONTEXT_TAG } from "@/context";

/**
 * Prompt caching for a call's Claude, which LiveKit's plugin does not ask for itself. Every reply
 * sends the whole conversation again, and without caching each is billed in full; with it, what the
 * last request sent is read at a twentieth of the price. The cost of one screening call on Sonnet
 * 5.5, 13 minutes, 58 requests, 557,954 input tokens, the last request 16,859:
 *
 *   uncached  557,954 × $2 / M                                       = $1.12
 *   cached    16,859 written × $2.50 / M + 541,095 read × $0.10 / M  = $0.10
 *
 * A request caches up to two points: the system prompt, and the end of the conversation, just before
 * the clock (context.ts), as the clock changes with every request and would otherwise break the
 * prefix the next one reads. The tools come before the system prompt, so its point covers them.
 */

/** Anthropic's default cache, which lives for five minutes from its last use. */
const EPHEMERAL = { type: "ephemeral" } as const;

/** The block, as the end of what is cached. */
function markBlockCached(block: Anthropic.ContentBlockParam): Anthropic.ContentBlockParam {
	return { ...block, cache_control: EPHEMERAL };
}

/** A message's blocks; the plugin leaves a lone text as a string. */
function listBlocks(message: Anthropic.MessageParam): Anthropic.ContentBlockParam[] {
	if (typeof message.content === "string") return [{ type: "text", text: message.content }];
	return message.content;
}

/** Whether a block is our context (context.ts), which changes with every request. */
function isContext(block: Anthropic.ContentBlockParam): boolean {
	return block.type === "text" && block.text.startsWith(`<${CONTEXT_TAG}>`);
}

/**
 * The conversation, cached up to its last block before the context:
 *
 *   user [words]                           → user [words*]
 *   user [words, clock]                    → user [words*, clock]
 *   assistant [reply], user "clock"        → assistant [reply*], user "clock"
 *   user [tool result, clock]              → user [tool result*, clock]
 */
export function markConversationCached(
	messages: readonly Anthropic.MessageParam[],
): Anthropic.MessageParam[] {
	const last = messages.at(-1);
	if (last === undefined) return [];
	const blocks = listBlocks(last);
	const before = messages.slice(0, -1);
	const end = blocks.at(-1);
	if (end === undefined) return [...messages];
	if (!isContext(end))
		return [...before, { ...last, content: [...blocks.slice(0, -1), markBlockCached(end)] }];
	const words = blocks.at(-2);
	if (words === undefined) return [...markConversationCached(before), last];
	return [...before, { ...last, content: [...blocks.slice(0, -2), markBlockCached(words), end] }];
}

/** The system prompt, cached to its end, and with it the tools before it. */
export function markSystemCached(
	system: readonly Anthropic.TextBlockParam[],
): Anthropic.TextBlockParam[] {
	const end = system.at(-1);
	if (end === undefined) return [];
	return [...system.slice(0, -1), { ...end, cache_control: EPHEMERAL }];
}

/** The plugin's Claude, each request cached as this file says. */
export class CachedClaude extends anthropic.LLM {
	protected override _buildAnthropicContext(chatCtx: llm.ChatContext) {
		const context = super._buildAnthropicContext(chatCtx);
		return {
			system: markSystemCached(context.system),
			messages: markConversationCached(context.messages),
		};
	}
}
