import type {
	ContentBlock,
	ContentBlockParam,
	MessageParam,
	ToolResultBlockParam,
} from "@anthropic-ai/sdk/resources/messages";
import type { AgentBlock, AgentEvent, JobSnapshot, ViewedPage } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * A session's conversation, between D1's events (agent_events) and the Messages API: the
 * history the model is handed each turn, rebuilt from the events; and the blocks of its answer,
 * kept as events.
 */

/** Who says a block, in the Messages API's terms. */
type Role = MessageParam["role"];

/**
 * The tag our own words to the model are wrapped in, in the recruiter's turn: how the model
 * tells them from the recruiter's, as its instructions say.
 */
export const CONTEXT_TAG = "xhire-context";

/** What the model is told of a call that never got an answer: its run stopped mid-way. */
const INTERRUPTED = "The call was interrupted before it ran; nothing was done.";

/**
 * The conversation as the model reads it, from the session's events in order. A run of
 * assistant-side blocks (thinking, text, tool calls) is one assistant message, and a run of the
 * recruiter's (each message after our note of the page it was written on, tool results) one user
 * message. Decisions
 * are not shown, as the result of a refused call says it; nor are errors, which are the page's to
 * word. A call with no result (its run stopped before it ran) is answered as interrupted, as the
 * API needs every call answered.
 *
 *   user-message "Publish it", tool-call toolu_01, tool-result toolu_01, assistant-message "Done"
 *   → user [text], assistant [tool_use], user [tool_result], assistant [text]
 */
export function historyOf(events: readonly AgentEvent[]): MessageParam[] {
	const answered = new Set(
		events.flatMap(({ block }) => (block.kind === "tool-result" ? [block.callId] : [])),
	);
	const messages: MessageParam[] = [];
	let unanswered: string[] = [];

	function add(role: Role, param: ContentBlockParam): void {
		const last = messages.at(-1);
		if (last !== undefined && last.role === role && Array.isArray(last.content))
			last.content.push(param);
		else messages.push({ role, content: [param] });
	}

	function answerInterrupted(): void {
		for (const callId of unanswered) add("user", interrupted(callId));
		unanswered = [];
	}

	for (const { block } of events) {
		const said = spoken(block);
		if (said === null) continue;
		if (said.role === "user") answerInterrupted();
		for (const param of [...said.before, said.param]) add(said.role, param);
		if (block.kind === "tool-call" && !answered.has(block.callId)) unanswered.push(block.callId);
	}
	answerInterrupted();
	return messages;
}

/**
 * The block as the Messages API takes it back, who says it (the recruiter's side: their
 * messages, tool results; or the agent's), and what goes before it in the same turn (our note of
 * the page a message was written on); null for a decision or an error, the page's alone.
 */
function spoken(
	block: AgentBlock,
): { role: Role; param: ContentBlockParam; before: ContentBlockParam[] } | null {
	const said = spokenAlone(block);
	if (said === null) return null;
	if (block.kind !== "user-message" || block.page === undefined) return { ...said, before: [] };
	return { ...said, before: [{ type: "text", text: onPage(block.page) }] };
}

/** The block as the Messages API takes it back, and who says it; null for one it never sees. */
function spokenAlone(block: AgentBlock): { role: Role; param: ContentBlockParam } | null {
	switch (block.kind) {
		case "job":
			return { role: "user", param: { type: "text", text: lookingAt(block.job) } };
		case "user-message":
			return { role: "user", param: { type: "text", text: block.text } };
		case "assistant-message":
			return { role: "assistant", param: { type: "text", text: block.text } };
		case "thinking":
			return {
				role: "assistant",
				param: { type: "thinking", thinking: block.text, signature: block.signature },
			};
		case "redacted-thinking":
			return { role: "assistant", param: { type: "redacted_thinking", data: block.data } };
		case "tool-call":
			return {
				role: "assistant",
				param: { type: "tool_use", id: block.callId, name: block.tool, input: block.input },
			};
		/**
		 * A tool's result, as the model reads it: its output alone. Its display (the job as the
		 * call left it, what changed in its text) is the page's, kept beside it in D1, and must
		 * never reach the model: every token of a result stays in the conversation.
		 */
		case "tool-result":
			return {
				role: "user",
				param: {
					type: "tool_result",
					tool_use_id: block.callId,
					content: JSON.stringify(block.output),
					is_error: block.failed,
				},
			};
		case "decision":
		case "error":
			return null;
	}
}

/**
 * The page a message was written on, as the model reads it before the message: our words, not
 * the recruiter's, so wrapped in CONTEXT_TAG; one line, tight, as it comes with every message.
 * The job's id is there for the tools; get-job reads the job whole when the model needs it.
 *   <xhire-context>The recruiter wrote this on /r/jobs/d20d…/assessment, the page of the job
 *   "Senior Software Engineer" (id d20d…, draft).</xhire-context>
 *   <xhire-context>The recruiter wrote this on /r/billing.</xhire-context>
 */
function onPage({ path, job }: ViewedPage): string {
	const about = job === null ? "" : `, the page of ${jobNamed(job)} (id ${job.id}, ${job.status})`;
	return `<${CONTEXT_TAG}>The recruiter wrote this on ${path}${about}.</${CONTEXT_TAG}>`;
}

/** A job by its title, as a sentence names it; an untitled draft as one. */
function jobNamed(job: { role: string | null }): string {
	if (job.role === null) return "an untitled job";
	return `the job ${JSON.stringify(job.role)}`;
}

/**
 * A job the recruiter brought in, as the model reads it, in a session kept before messages carried
 * their page: our words, not theirs, so wrapped in CONTEXT_TAG, with the job as it was then, in
 * JSON.
 *
 *   <xhire-context>The recruiter is looking at this job; "this job" means it. As it was when
 *   they wrote: {"id":"…","status":"draft","role":"Staff Engineer",…}</xhire-context>
 */
function lookingAt(job: JobSnapshot): string {
	const note = `The recruiter is looking at this job; "this job" means it. As it was when they wrote: ${JSON.stringify(job)}`;
	return `<${CONTEXT_TAG}>${note}</${CONTEXT_TAG}>`;
}

/** The answer to a call whose run stopped before it ran. */
function interrupted(callId: string): ToolResultBlockParam {
	return { type: "tool_result", tool_use_id: callId, content: INTERRUPTED, is_error: true };
}

/**
 * The blocks of the model's answer, in order, as events keep them: its thinking, its text and
 * its tool calls. Empty text, which the model sometimes sends before a tool call, is dropped.
 */
export function blocksOf(content: readonly ContentBlock[]): AgentBlock[] {
	return content.flatMap((block): AgentBlock[] => {
		switch (block.type) {
			case "thinking":
				return [{ kind: "thinking", text: block.thinking, signature: block.signature }];
			case "redacted_thinking":
				return [{ kind: "redacted-thinking", data: block.data }];
			case "text":
				if (block.text.trim() === "") return [];
				return [{ kind: "assistant-message", text: block.text }];
			case "tool_use":
				return [
					{
						kind: "tool-call",
						callId: block.id,
						tool: block.name,
						input: z.json().parse(block.input),
					},
				];
			default:
				return [];
		}
	});
}
