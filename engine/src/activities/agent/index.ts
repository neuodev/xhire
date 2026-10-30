import type {
	ContentBlockParam,
	MessageParam,
	StopReason,
} from "@anthropic-ai/sdk/resources/messages";
import { safeAsync, type Tokens } from "@xhire/common";
import { CursorError, models } from "@xhire/db/node";
import type { AgentBlock, AgentEvent, JobSnapshot } from "@xhire/db/schemas";
import type { AgentArgs } from "@xhire/workflows";
import { z } from "zod";

import { Draft } from "@/agent/draft";
import { blocksOf, historyOf } from "@/agent/history";
import { AGENT_MAX_TOKENS, AGENT_MODEL } from "@/agent/model";
import { agentInstructions } from "@/agent/prompt";
import { AGENT_TOOLS, findTool } from "@/agent/tools";
import { jobSnapshot } from "@/agent/tools/jobs";
import { STALE } from "@/agent/tools/pages";
import { type Reply, ToolError, toClaude } from "@/agent/tools/tool";
import { type ClaudeRequest, streamed, tokensOf } from "@/clients/anthropic";
import { putObject } from "@/clients/r2";
import { publish } from "@/clients/stream";
import { promptKey, requestKey } from "@/screening/prompts";

/**
 * The agent workflow's activities, each one retry-safe step: opening the session in D1, asking
 * the model for its next turn, running one tool call, and keeping events and the session's title.
 */

/** How a turn's request is kept: indented, for a person to read it. */
const JSON_TYPE = "application/json";
const JSON_INDENT = 2;

const encoder = new TextEncoder();

/**
 * Where a run starts from: how many events the session has, whether it is named, and the last
 * job the recruiter brought in (null for none).
 */
export type Opened = { seq: number; named: boolean; job: JobSnapshot | null };

/**
 * Opens the session in D1, if web has not already, and says where its events stand, so a new
 * run of a session carries on from its last event.
 */
export async function openAgentSession({
	args,
	now,
}: {
	args: AgentArgs;
	now: number;
}): Promise<Opened> {
	const { sessionId, orgId, userId } = args;
	await models.agents.open({ id: sessionId, orgId, userId, createdAt: now });
	const [session, events] = await Promise.all([
		models.agents.session({ orgId, userId, id: sessionId }),
		models.agents.events({ sessionId, after: 0 }),
	]);
	if (session === null) throw new Error(`Session ${sessionId} is not the recruiter's`);
	return { seq: lastSeq(events), named: session.title !== null, job: lastJob(events) };
}

/** The place of the session's last event; 0 before its first. */
function lastSeq(events: readonly AgentEvent[]): number {
	const last = events.at(-1);
	if (last === undefined) return 0;
	return last.seq;
}

/** The last job the recruiter brought into the session, as it was then; null for none. */
function lastJob(events: readonly AgentEvent[]): JobSnapshot | null {
	const jobs = events.flatMap(({ block }) => (block.kind === "job" ? [block.job] : []));
	const last = jobs.at(-1);
	if (last === undefined) return null;
	return last;
}

/**
 * The job a message came with, as it is now, for the session to keep with the message; null
 * when it is not the recruiter's organisation's.
 */
export async function snapshotJob({
	session,
	jobId,
}: {
	session: AgentArgs;
	jobId: string;
}): Promise<JobSnapshot | null> {
	return jobSnapshot(session.orgId, jobId);
}

/**
 * Keeps the events, in order; ones kept already, by their ids, are left as they were. Then tells
 * the session's pages, which read them from D1 (and drop the draft they replace).
 */
export async function saveAgentEvents(events: AgentEvent[]): Promise<void> {
	await models.agents.append(events);
	const last = events.at(-1);
	if (last === undefined) return;
	await publish(last.sessionId, [{ kind: "saved", seq: last.seq }]);
}

/** Names the session, as the history lists it. */
export async function nameAgentSession({
	sessionId,
	title,
}: {
	sessionId: string;
	title: string;
}): Promise<void> {
	await models.agents.name(sessionId, title);
}

/** The model's turn: the blocks it answered with, why it stopped, and what it took. */
export type AgentAnswer = { blocks: AgentBlock[]; stopReason: StopReason | null; tokens: Tokens };

/**
 * Asks the model for its next turn, from the session as D1 keeps it: its instructions, its
 * tools, and every event so far. Asked directly, never batched: the recruiter is waiting, and
 * watches the turn being written, streamed to their page (Draft). The instructions, the tools and
 * the conversation so far are cached, so each turn pays full price only for what is new since the
 * last.
 *
 * The whole request is kept in the bucket first, for debugging, a turn that fails too: under the
 * session, named by the events it was asked after, so a retried turn writes over its own file.
 *   12 events so far → prompts/agent/<session id>/turn-12.request.json
 */
export async function askAgent(args: AgentArgs): Promise<AgentAnswer> {
	const events = await models.agents.events({ sessionId: args.sessionId, after: 0 });
	const draft = new Draft(args.sessionId);
	const request: ClaudeRequest = {
		model: AGENT_MODEL,
		max_tokens: AGENT_MAX_TOKENS,
		thinking: { type: "adaptive", display: "summarized" },
		system: [
			{
				type: "text",
				text: agentInstructions(args, Date.now()),
				cache_control: { type: "ephemeral" },
			},
		],
		tools: AGENT_TOOLS.map(toClaude),
		messages: cachedUpToHere(historyOf(events)),
	};
	await putObject({
		key: requestKey(promptKey("agent", args.sessionId, `turn-${events.length}`)),
		bytes: encoder.encode(JSON.stringify(request, null, JSON_INDENT)),
		contentType: JSON_TYPE,
	});
	const message = await streamed(request, (event) => draft.see(event));
	await draft.end();
	return {
		blocks: blocksOf(message.content),
		stopReason: message.stop_reason,
		tokens: tokensOf(message),
	};
}

/**
 * The conversation with a cache breakpoint on its last block, so the next turn reads all of it
 * from the cache. The last block is always the recruiter's side: their message or a tool result.
 */
function cachedUpToHere(messages: MessageParam[]): MessageParam[] {
	const last = messages.at(-1);
	if (last === undefined || !Array.isArray(last.content)) return messages;
	const block = last.content.at(-1);
	if (block === undefined) return messages;
	const content: ContentBlockParam[] = [...last.content.slice(0, -1), withBreakpoint(block)];
	return [...messages.slice(0, -1), { role: last.role, content }];
}

/** The block, marked as where the cache ends, when its kind can be: text and tool results. */
function withBreakpoint(block: ContentBlockParam): ContentBlockParam {
	if (block.type === "text") return { ...block, cache_control: { type: "ephemeral" } };
	if (block.type === "tool_result") return { ...block, cache_control: { type: "ephemeral" } };
	return block;
}

/**
 * What a tool call gave back, as a tool-result keeps it: what the model reads, what only the page
 * shows (left out when the tool gave none), and whether it failed.
 */
export type ToolOutcome = {
	output: z.core.util.JSONType;
	display?: z.core.util.JSONType;
	failed: boolean;
};

/**
 * Runs one of the model's tool calls, as the recruiter, within their organisation. An unknown
 * tool, an input the tool's schema refuses, a ToolError (no such job, not a draft) and a cursor
 * that is not its list's (CursorError) are the model's to read and act on, so they come back
 * failed; anything else (D1 unreachable) throws,
 * for Temporal to try again. `id` is the workflow's, the same on every attempt.
 */
export async function runAgentTool({
	session,
	tool: name,
	input,
	id,
}: {
	session: AgentArgs;
	tool: string;
	input: unknown;
	id: string;
}): Promise<ToolOutcome> {
	const found = findTool(name);
	if (found === undefined) return { output: `There is no tool named ${name}.`, failed: true };
	const parsed = found.input.safeParse(input);
	if (!parsed.success) return { output: z.prettifyError(parsed.error), failed: true };
	const result = await safeAsync(() => found.run({ session, id }, parsed.data));
	if (result.succeeded()) return outcomeOf(result.unwrap());
	const error = result.error();
	if (error instanceof ToolError) return { output: error.message, failed: true };
	if (error instanceof CursorError) return { output: STALE, failed: true };
	throw error;
}

/** A tool's reply as a result keeps it, as JSON; its display left out when it has none. */
function outcomeOf({ output, display }: Reply<unknown>): ToolOutcome {
	if (display === undefined) return { output: asJson(output), failed: false };
	return { output: asJson(output), display: asJson(display), failed: false };
}

/** What a tool returned, as JSON: fields it left undefined are dropped, as JSON drops them. */
function asJson(value: unknown): z.core.util.JSONType {
	return z.json().parse(JSON.parse(JSON.stringify(value)));
}
