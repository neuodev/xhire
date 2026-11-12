import { session } from "@test/agent";
import { localBucket } from "@test/bucket";
import { type Answer, streamedAnswer } from "@test/claude";
import { memoryDb } from "@test/db";
import { HOSTS_BY_ENVIRONMENT, newEventId, type SessionId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { AgentEvent } from "@xhire/db/schemas";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	askAgent,
	nameAgentSession,
	openAgentSession,
	runAgentTool,
	saveAgentEvents,
	viewPage,
} from "@/activities/agent";

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket each turn's request is kept in. */
const { text, stubEnv } = await localBucket("xhire");

beforeAll(() => {
	memoryDb();
});

/** Where the live stream is in development, which tests run in: http://localhost:8787. */
const STREAM_URL = HOSTS_BY_ENVIRONMENT.development.stream;

/**
 * Stands in for Claude, which answers with `answer` streamed, and the live stream, which takes
 * every publish; returns the mock to inspect both.
 */
function serve(answer: Answer = { content: [], stop_reason: "end_turn", usage: USAGE }) {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		if (String(input).startsWith(STREAM_URL)) return new Response(null, { status: 204 });
		return streamedAnswer(answer, { 1: ["You have ", "no jobs yet."] });
	});
}

/** What a turn took. */
const USAGE = {
	input_tokens: 100,
	output_tokens: 20,
	cache_creation_input_tokens: 3_000,
	cache_read_input_tokens: null,
};

/** What was published to the live stream, one batch per publish. */
function published(fetch: ReturnType<typeof serve>): unknown[] {
	return fetch.mock.calls
		.filter(([input]) => String(input).startsWith(STREAM_URL))
		.map(([, init]) => JSON.parse(String(init?.body)));
}

beforeEach(() => {
	stubEnv();
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
	vi.stubEnv("STREAM_SECRET", "stream-secret");
	serve();
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

/** The recruiter's message as the session's event at `seq`. */
function said(sessionId: SessionId, seq: number, text: string): AgentEvent {
	return {
		id: newEventId(),
		sessionId,
		seq,
		block: { kind: "user-message", text },
		createdAt: seq,
	};
}

describe("openAgentSession", () => {
	it("opens a new session with nothing in it", async () => {
		const args = session();

		expect(await openAgentSession({ args, now: 1 })).toEqual({ seq: 0, named: false });
		expect(await models.agents.session({ ...args, id: args.sessionId })).toMatchObject({
			createdAt: 1,
			title: null,
		});
	});

	it("carries on from a session's last event and its title", async () => {
		const args = session();
		await openAgentSession({ args, now: 1 });
		await saveAgentEvents([
			said(args.sessionId, 1, "Hi"),
			said(args.sessionId, 2, "Fill this job in"),
		]);
		await nameAgentSession({ sessionId: args.sessionId, title: "Fill this job in" });

		expect(await openAgentSession({ args, now: 5 })).toEqual({ seq: 2, named: true });
	});

	it("refuses a session that is another recruiter's", async () => {
		const args = session();
		await openAgentSession({ args, now: 1 });

		await expect(
			openAgentSession({ args: { ...args, userId: session().userId }, now: 1 }),
		).rejects.toThrow("is not the recruiter's");
	});
});

describe("viewPage", () => {
	it("names the page's job in a few words, and none for a page about no job", async () => {
		const args = session();
		const draft = await models.jobs.create(args.orgId, args.userId);
		const path = `/r/jobs/${draft.id}`;

		expect(await viewPage({ session: args, page: { path, jobId: draft.id } })).toEqual({
			path,
			job: { id: draft.id, role: null, status: "draft" },
		});
		expect(await viewPage({ session: args, page: { path: "/r/billing", jobId: null } })).toEqual({
			path: "/r/billing",
			job: null,
		});
	});

	it("names no job of another organisation's", async () => {
		const args = session();
		const theirs = await models.jobs.create(session().orgId, args.userId);
		const page = { path: `/r/jobs/${theirs.id}`, jobId: theirs.id };

		expect(await viewPage({ session: args, page })).toEqual({ path: page.path, job: null });
	});
});

describe("askAgent", () => {
	it("asks for a turn from the session as D1 keeps it, thinking, with every tool, cached", async () => {
		const args = session();
		await openAgentSession({ args, now: 1 });
		await saveAgentEvents([said(args.sessionId, 1, "How many jobs do we have?")]);
		const fetch = serve({
			content: [
				{ type: "thinking", thinking: "List them.", signature: "sig" },
				{ type: "tool_use", id: "toolu_01", name: "list-jobs", input: {} },
			],
			stop_reason: "tool_use",
			usage: USAGE,
		});

		const answer = await askAgent(args);

		expect(answer).toEqual({
			blocks: [
				{ kind: "thinking", text: "List them.", signature: "sig" },
				{ kind: "tool-call", callId: "toolu_01", tool: "list-jobs", input: {} },
			],
			stopReason: "tool_use",
			tokens: { inputTokens: 100, outputTokens: 20, cacheWriteTokens: 3_000, cacheReadTokens: 0 },
		});
		const [, init] =
			fetch.mock.calls.find(([input]) => !String(input).startsWith(STREAM_URL)) ?? [];
		const body = JSON.parse(String(init?.body));
		expect(body).toMatchObject({
			model: "claude-sonnet-5-5",
			thinking: { type: "adaptive", display: "summarized" },
			system: [{ type: "text", cache_control: { type: "ephemeral" } }],
			messages: [
				{
					role: "user",
					content: [
						{
							type: "text",
							text: "How many jobs do we have?",
							cache_control: { type: "ephemeral" },
						},
					],
				},
			],
		});
		expect(body.tools.map((tool: { name: string }) => tool.name)).toContain("publish-job");
		// Kept before it was sent, named by the one event the turn was asked after.
		const stored = text(`agent/${args.sessionId}/prompts/turn-1.json`);
		if (stored === null) throw new Error("The turn's request was not kept");
		// What was sent, all of it but the `stream: true` the SDK adds.
		expect({ ...JSON.parse(stored), stream: true }).toEqual(body);
	});

	it("keeps the turn's request even when the model fails it, for debugging", async () => {
		const args = session();
		await openAgentSession({ args, now: 1 });
		await saveAgentEvents([said(args.sessionId, 1, "How many jobs do we have?")]);
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json(
				{ type: "error", error: { type: "invalid_request_error", message: "Bad request" } },
				{ status: 400 },
			),
		);

		await expect(askAgent(args)).rejects.toMatchObject({ type: "ClaudeRequestRejected" });
		expect(text(`agent/${args.sessionId}/prompts/turn-1.json`)).not.toBeNull();
	});

	it("streams the turn to the session's pages as it is written, before it returns", async () => {
		const args = session();
		await openAgentSession({ args, now: 1 });
		await saveAgentEvents([said(args.sessionId, 1, "How many jobs do we have?")]);
		const fetch = serve({
			content: [
				{ type: "thinking", thinking: "List them.", signature: "sig" },
				{ type: "text", text: "You have no jobs yet." },
			],
			stop_reason: "end_turn",
			usage: USAGE,
		});

		await askAgent(args);

		// The reply came in two pieces, joined as they arrived together.
		expect(published(fetch).at(-1)).toEqual([
			{ kind: "delta", draft: expect.any(String), index: 0, block: "thinking", text: "List them." },
			{
				kind: "delta",
				draft: expect.any(String),
				index: 1,
				block: "text",
				text: "You have no jobs yet.",
			},
		]);
	});
});

describe("saveAgentEvents", () => {
	it("tells the session's pages how far D1 has the session", async () => {
		const args = session();
		await openAgentSession({ args, now: 1 });
		const fetch = serve();

		await saveAgentEvents([said(args.sessionId, 1, "Hi"), said(args.sessionId, 2, "Anyone?")]);
		await saveAgentEvents([]);

		expect(published(fetch)).toEqual([[{ kind: "saved", seq: 2 }]]);
	});
});

describe("runAgentTool", () => {
	it("runs the tool as the recruiter, and hands back what it returned as JSON", async () => {
		const args = session();

		const outcome = await runAgentTool({ session: args, tool: "list-jobs", input: {}, id: "1" });

		expect(outcome).toEqual({ output: { jobs: [], next: null }, failed: false });
	});

	it("keeps what a write shows the page apart from the OK the model reads", async () => {
		const args = session();
		const id = crypto.randomUUID();

		const outcome = await runAgentTool({ session: args, tool: "create-job", input: {}, id });

		expect(outcome).toMatchObject({
			output: { jobId: id },
			display: { job: { id, status: "draft" } },
			failed: false,
		});
	});

	it("answers a cursor that is not its list's as failed, rather than a retry", async () => {
		const outcome = await runAgentTool({
			session: session(),
			tool: "list-transactions",
			input: { after: "not a cursor" },
			id: crypto.randomUUID(),
		});

		expect(outcome).toEqual({ output: expect.stringContaining("first page"), failed: true });
	});

	it("answers an unknown tool, a refused input, and a ToolError as failed, for the model to read", async () => {
		const args = session();
		const run = (tool: string, input: unknown) =>
			runAgentTool({ session: args, tool, input, id: crypto.randomUUID() });

		expect(await run("hire-everyone", {})).toEqual({
			output: "There is no tool named hire-everyone.",
			failed: true,
		});
		expect(await run("get-job", { jobId: "1" })).toMatchObject({ failed: true });
		expect(await run("get-job", { jobId: crypto.randomUUID() })).toEqual({
			output: "No such job in this organisation.",
			failed: true,
		});
	});

	it("throws what is not the model's to read, for Temporal to try again", async () => {
		const args = session();
		vi.spyOn(models.jobs, "list").mockRejectedValue(new Error("D1 is unreachable"));

		await expect(
			runAgentTool({ session: args, tool: "list-jobs", input: {}, id: "1" }),
		).rejects.toThrow("D1 is unreachable");
	});
});
