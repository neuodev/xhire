import type { AgentBlock, AgentError, AgentEvent, JobSnapshot } from "@xhire/db/schemas";
import { AGENT_CONFIRM_TOOLS, type AgentStreamDraft } from "@xhire/workflows";
import type { z } from "zod";

/**
 * A session's conversation as the page shows it, one item per thing on screen, built from what D1
 * keeps (its events), what the recruiter sent that D1 does not have yet, and the turn being
 * written (the stream's draft):
 *
 *   job        the job the recruiter was looking at as they wrote, as it was then
 *   user       a message of theirs, `pending` until D1 has it
 *   reply      the agent's answer, `writing` while it streams
 *   thought    the agent's thinking, `writing` while it streams
 *   tool       a call to a tool, with its result once it ran and the recruiter's decision on it
 *   error      why the agent could not go on (the page words it)
 */
export type Item =
	| { kind: "job"; id: string; job: JobSnapshot }
	| { kind: "user"; id: string; text: string; pending: boolean }
	| { kind: "reply"; id: string; text: string; writing: boolean }
	| { kind: "thought"; id: string; text: string; writing: boolean }
	| ({ kind: "tool"; id: string } & Call)
	| { kind: "error"; id: string; reason: AgentError };

/** A tool call: what the model asked for, and what came of it so far. */
export type Call = {
	callId: string;
	tool: string;
	/** Null while the model is still writing it. */
	input: z.core.util.JSONType | null;
	/** Null until the tool ran (or the recruiter refused it). */
	result: Result | null;
	/** The recruiter's answer to a call that waits for it: null until they gave one. */
	decision: boolean | null;
};

/** What a tool gave back, as the model read it, and whether it failed. */
export type Result = {
	output: z.core.util.JSONType;
	/** What only the page reads of it (the job as the call left it, what changed); null for none. */
	display: z.core.util.JSONType | null;
	failed: boolean;
};

/** A message the recruiter sent, which D1 may not have yet. */
export type Sent = { id: string; text: string };

/**
 * Where the turn stands, for the page to show what comes next:
 *   working  the agent is on it: a message waits for its answer, or a tool runs
 *   asking   a call waits for the recruiter's decision
 *   idle     the agent answered, and waits for the recruiter
 */
export type Phase = "working" | "asking" | "idle";

/** The conversation's items, in order. `decided` holds decisions given that D1 has not yet. */
export function itemsOf({
	events,
	sent,
	draft,
	decided,
}: {
	events: AgentEvent[];
	sent: Sent[];
	draft: AgentStreamDraft[];
	decided: Record<string, boolean>;
}): Item[] {
	const blocks = events.map((event) => event.block);
	const results = new Map(
		blocks
			.filter(ofKind("tool-result"))
			.map((block): [string, Result] => [
				block.callId,
				{ output: block.output, display: block.display ?? null, failed: block.failed },
			]),
	);
	const decisions = new Map(
		blocks
			.filter(ofKind("decision"))
			.map((block): [string, boolean] => [block.callId, block.approved]),
	);
	const saved = events.flatMap((event): Item[] => {
		const { block, id } = event;
		switch (block.kind) {
			case "job":
				return [{ kind: "job", id, job: block.job }];
			case "user-message":
				return [{ kind: "user", id, text: block.text, pending: false }];
			case "assistant-message":
				return [{ kind: "reply", id, text: block.text, writing: false }];
			case "thinking":
				return [{ kind: "thought", id, text: block.text, writing: false }];
			case "tool-call":
				return [
					{
						kind: "tool",
						id,
						callId: block.callId,
						tool: block.tool,
						input: block.input,
						result: results.get(block.callId) ?? null,
						decision: decisionOf(block.callId, decisions, decided),
					},
				];
			case "error":
				return [{ kind: "error", id, reason: block.reason }];
			// Shown with their call (tool-result, decision), or not at all (redacted-thinking).
			default:
				return [];
		}
	});
	const kept = new Set(events.map((event) => event.id));
	const pending = sent
		.filter((message) => !kept.has(message.id))
		.map((message): Item => ({ ...message, kind: "user", pending: true }));
	return [...saved, ...pending, ...draftItems(draft)];
}

/** Picks the blocks of one kind: blocks.filter(ofKind("decision")) gives the decisions. */
function ofKind<Kind extends AgentBlock["kind"]>(kind: Kind) {
	return (block: AgentBlock): block is Extract<AgentBlock, { kind: Kind }> => block.kind === kind;
}

/** The recruiter's decision on a call: kept in D1, else just given on the page, else none yet. */
function decisionOf(
	callId: string,
	decisions: Map<string, boolean>,
	decided: Record<string, boolean>,
): boolean | null {
	const kept = decisions.get(callId);
	if (kept !== undefined) return kept;
	const given = decided[callId];
	if (given !== undefined) return given;
	return null;
}

/**
 * The turn being written, as items: its pieces joined by block, in the order the blocks began.
 *   [delta 0 thinking "List ", delta 0 thinking "them.", tool 1 list-jobs]
 *   → [thought "List them." writing, tool list-jobs (input on its way)]
 */
function draftItems(draft: AgentStreamDraft[]): Item[] {
	const blocks = new Map<number, Item>();
	for (const message of draft)
		blocks.set(message.index, joined(blocks.get(message.index), message));
	return [...blocks.values()];
}

/** A draft block with one more piece of it: the first piece starts it. */
function joined(item: Item | undefined, message: AgentStreamDraft): Item {
	const id = `${message.draft}-${message.index}`;
	if (message.kind === "tool")
		return {
			kind: "tool",
			id,
			callId: id,
			tool: message.tool,
			input: null,
			result: null,
			decision: null,
		};
	const kind = message.block === "text" ? "reply" : "thought";
	if (item === undefined || !("text" in item))
		return { kind, id, text: message.text, writing: true };
	return { kind, id, text: item.text + message.text, writing: true };
}

/**
 * Where the turn stands (Phase), from the items: the last one says it.
 *   … user message, or a job                → working (its answer is on its way)
 *   … a thought, or a reply being written   → working (the turn goes on)
 *   … a call with no result yet             → asking when it waits for a decision, else working
 *   … a call's result                       → working (the model reads it next)
 *   … a finished reply, an error            → idle
 */
export function phaseOf(items: Item[]): Phase {
	const last = items.at(-1);
	if (last === undefined) return "idle";
	switch (last.kind) {
		case "job":
		case "user":
			return "working";
		case "thought":
			return "working";
		case "reply":
			return last.writing ? "working" : "idle";
		case "tool":
			if (last.result !== null) return "working";
			return waitsForDecision(last) ? "asking" : "working";
		case "error":
			return "idle";
	}
}

/** Whether the call waits for the recruiter to approve or refuse it. */
export function waitsForDecision(call: Call): boolean {
	return AGENT_CONFIRM_TOOLS.includes(call.tool) && call.decision === null && call.result === null;
}
