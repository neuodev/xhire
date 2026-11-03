import type { ContentBlock } from "@anthropic-ai/sdk/resources/messages";
import { asJobId, asSessionId, newEventId } from "@xhire/common";
import type { AgentBlock, AgentEvent, JobSnapshot } from "@xhire/db/schemas";
import { describe, expect, it } from "vitest";

import { blocksOf, historyOf } from "@/agent/history";

const SESSION = asSessionId("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** The blocks as a session's events, in order from 1. */
function events(...blocks: AgentBlock[]): AgentEvent[] {
	return blocks.map((block, index) => ({
		id: newEventId(),
		sessionId: SESSION,
		seq: index + 1,
		block,
		createdAt: index,
	}));
}

const ask: AgentBlock = { kind: "user-message", text: "Publish the Staff Engineer job" };
const thought: AgentBlock = { kind: "thinking", text: "It is complete.", signature: "sig" };
const call: AgentBlock = {
	kind: "tool-call",
	callId: "toolu_01",
	tool: "publish-job",
	input: { jobId: "j1" },
};
const approved: AgentBlock = { kind: "decision", callId: "toolu_01", approved: true };
const result: AgentBlock = {
	kind: "tool-result",
	callId: "toolu_01",
	output: { published: true },
	failed: false,
};
const reply: AgentBlock = { kind: "assistant-message", text: "It's live." };

describe("historyOf", () => {
	it("joins each side's run of blocks into one message, leaving decisions and errors out", () => {
		const failed: AgentBlock = { kind: "error", reason: "failed" };

		expect(historyOf(events(ask, thought, call, approved, result, reply, failed))).toEqual([
			{ role: "user", content: [{ type: "text", text: "Publish the Staff Engineer job" }] },
			{
				role: "assistant",
				content: [
					{ type: "thinking", thinking: "It is complete.", signature: "sig" },
					{ type: "tool_use", id: "toolu_01", name: "publish-job", input: { jobId: "j1" } },
				],
			},
			{
				role: "user",
				content: [
					{
						type: "tool_result",
						tool_use_id: "toolu_01",
						content: '{"published":true}',
						is_error: false,
					},
				],
			},
			{ role: "assistant", content: [{ type: "text", text: "It's live." }] },
		]);
	});

	it("hands the model a result's output alone, never what it shows the page", () => {
		const shown: AgentBlock = {
			...result,
			output: { ok: true },
			display: { job: { id: "j1", role: "Staff Engineer" }, changes: { role: [] } },
		};

		const [, , user] = historyOf(events(ask, call, shown));

		expect(user?.content).toEqual([
			{ type: "tool_result", tool_use_id: "toolu_01", content: '{"ok":true}', is_error: false },
		]);
		expect(JSON.stringify(user)).not.toContain("Staff Engineer");
	});

	it("hands back redacted thinking as it came, and a failed result as an error", () => {
		const redacted: AgentBlock = { kind: "redacted-thinking", data: "EmwK" };
		const failed: AgentBlock = { ...result, output: "No such job.", failed: true };

		const [, assistant, user] = historyOf(events(ask, redacted, call, failed));

		expect(assistant?.content).toEqual([
			{ type: "redacted_thinking", data: "EmwK" },
			{ type: "tool_use", id: "toolu_01", name: "publish-job", input: { jobId: "j1" } },
		]);
		expect(user?.content).toEqual([
			{ type: "tool_result", tool_use_id: "toolu_01", content: '"No such job."', is_error: true },
		]);
	});

	it("hands over the page a message was written on as one line of our context, before it", () => {
		const id = asJobId("3f2b8c1d-5e6a-4b7c-8d9e-0f1a2b3c4d5e");
		const onJob: AgentBlock = {
			kind: "user-message",
			text: "Make five years bold",
			page: {
				path: `/r/jobs/${id}`,
				job: { id, role: "Senior Software Engineer", status: "draft" },
			},
		};
		const onBilling: AgentBlock = {
			kind: "user-message",
			text: "How much is left?",
			page: { path: "/r/billing", job: null },
		};

		const [message] = historyOf(events(onJob, onBilling));

		expect(message?.content).toEqual([
			{
				type: "text",
				text: `<xhire-context>The recruiter wrote this on /r/jobs/${id}, the page of the job "Senior Software Engineer" (id ${id}, draft).</xhire-context>`,
			},
			{ type: "text", text: "Make five years bold" },
			{
				type: "text",
				text: "<xhire-context>The recruiter wrote this on /r/billing.</xhire-context>",
			},
			{ type: "text", text: "How much is left?" },
		]);
	});

	it("names an untitled draft's page as an untitled job", () => {
		const id = asJobId("3f2b8c1d-5e6a-4b7c-8d9e-0f1a2b3c4d5e");
		const message: AgentBlock = {
			kind: "user-message",
			text: "Fill it in",
			page: { path: `/r/jobs/${id}`, job: { id, role: null, status: "draft" } },
		};

		expect(JSON.stringify(historyOf(events(message)))).toContain("the page of an untitled job (id");
	});

	it("hands over a job brought in before messages carried their page, ahead of their message", () => {
		const job: JobSnapshot = {
			id: asJobId("3f2b8c1d-5e6a-4b7c-8d9e-0f1a2b3c4d5e"),
			status: "draft",
			role: "Staff Engineer",
			description: null,
			seniority: null,
			employmentType: null,
			workplace: null,
			location: null,
			skills: [],
			budget: {
				analysis: null,
				screening: null,
				assessment: null,
				technical: null,
			},
			link: null,
		};

		const [message] = historyOf(events({ kind: "job", job }, ask));

		expect(message).toEqual({
			role: "user",
			content: [
				{
					type: "text",
					text: `<xhire-context>The recruiter is looking at this job; "this job" means it. As it was when they wrote: ${JSON.stringify(job)}</xhire-context>`,
				},
				{ type: "text", text: "Publish the Staff Engineer job" },
			],
		});
	});

	it("puts two messages sent one after the other in one turn", () => {
		const more: AgentBlock = { kind: "user-message", text: "And close the old one" };

		expect(historyOf(events(ask, more))).toEqual([
			{
				role: "user",
				content: [
					{ type: "text", text: "Publish the Staff Engineer job" },
					{ type: "text", text: "And close the old one" },
				],
			},
		]);
	});

	it("answers a call its run never ran as interrupted, before what the recruiter says next", () => {
		const next: AgentBlock = { kind: "user-message", text: "Hello?" };
		const interrupted = {
			type: "tool_result",
			tool_use_id: "toolu_01",
			content: "The call was interrupted before it ran; nothing was done.",
			is_error: true,
		};

		expect(historyOf(events(ask, call, next)).at(-1)).toEqual({
			role: "user",
			content: [interrupted, { type: "text", text: "Hello?" }],
		});
		expect(historyOf(events(ask, call)).at(-1)).toEqual({ role: "user", content: [interrupted] });
	});
});

describe("blocksOf", () => {
	it("keeps the model's thinking, text and tool calls in order, dropping empty text", () => {
		const content: ContentBlock[] = [
			{ type: "thinking", thinking: "It is complete.", signature: "sig" },
			{ type: "redacted_thinking", data: "EmwK" },
			{ type: "text", text: "  ", citations: null },
			{
				type: "tool_use",
				id: "toolu_01",
				name: "publish-job",
				input: { jobId: "j1" },
				caller: { type: "direct" },
			},
			{ type: "text", text: "Publishing it.", citations: null },
		];

		expect(blocksOf(content)).toEqual([
			thought,
			{ kind: "redacted-thinking", data: "EmwK" },
			call,
			{ kind: "assistant-message", text: "Publishing it." },
		]);
	});
});
