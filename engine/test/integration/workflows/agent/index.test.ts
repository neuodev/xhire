import { fileURLToPath } from "node:url";
import { TestWorkflowEnvironment } from "@temporalio/testing";
import { bundleWorkflowCode, Worker } from "@temporalio/worker";
import { session } from "@test/agent";
import { waitUntilSettled } from "@test/temporal";
import { asJobId, type JobId, newEventId } from "@xhire/common";
import type { AgentBlock, AgentEvent, ModelUsage, ViewedPage } from "@xhire/db/schemas";
import {
	AGENT_SIGNAL,
	AGENT_WORKFLOW,
	type AgentArgs,
	type AgentInput,
	agentWorkflowId,
} from "@xhire/workflows";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type * as real from "@/activities";
import type { AgentAnswer } from "@/activities/agent";
import { bundlerOptions } from "@/bundler";

/** The workflows, bundled for the test's worker as the engine bundles them. */
const WORKFLOWS = fileURLToPath(new URL("../../../../src/workflows/index.ts", import.meta.url));

/** The task queue the test's workers poll. */
const TASK_QUEUE = "agent-test";

/** The engine's activities, which each test stubs. */
type Activities = typeof real;

/** The time-skipping test server, started once for the file. */
let env: TestWorkflowEnvironment;

/** The workflows' bundled code, built once for the file. */
let bundle: string;

beforeAll(async () => {
	env = await TestWorkflowEnvironment.createTimeSkipping();
	({ code: bundle } = await bundleWorkflowCode({ workflowsPath: WORKFLOWS, ...bundlerOptions }));
});

afterAll(async () => {
	await env.teardown();
});

/** The draft's id. */
const JOB_ID = asJobId("3f2b8c1d-5e6a-4b7c-8d9e-0f1a2b3c4d5e");

/** The draft's page, as viewPage describes it. */
const VIEWED: ViewedPage = {
	path: `/r/jobs/${JOB_ID}`,
	job: { id: JOB_ID, role: "Staff Engineer", status: "draft" },
};

/** A turn of the model's: these blocks, having read 100 tokens and written 20. */
function turn(...blocks: AgentBlock[]): AgentAnswer {
	return {
		blocks,
		stopReason: "end_turn",
		tokens: { inputTokens: 100, outputTokens: 20, cacheWriteTokens: 0, cacheReadTokens: 0 },
	};
}

/** The model saying `text`. */
function says(text: string): AgentAnswer {
	return turn({ kind: "assistant-message", text });
}

/** The model calling `tool` as its call toolu_<n>. */
function calls(tool: string, n: number, input: object = {}): AgentAnswer {
	return turn({ kind: "tool-call", callId: `toolu_0${n}`, tool, input: { ...input } });
}

/** A message from the recruiter, on the job's page when one is given, else the agent's. */
function message(text: string, jobId: JobId | null = null): AgentInput {
	const page = jobId === null ? { path: "/r/agent", jobId } : { path: `/r/jobs/${jobId}`, jobId };
	return { kind: "message", id: newEventId(), text, page };
}

/**
 * The agent's activities stubbed: the model answers with `answers` in turn (a failure where one
 * is an Error), every tool returns { ok: true }, and what each activity got is kept.
 */
function stub(answers: (AgentAnswer | Error)[]) {
	const events: AgentEvent[] = [];
	const ran: { tool: string; input: unknown }[] = [];
	const titles: string[] = [];
	const usage: ModelUsage[] = [];
	const activities: Pick<
		Activities,
		| "openAgentSession"
		| "saveAgentEvents"
		| "nameAgentSession"
		| "viewPage"
		| "recordUsage"
		| "askAgent"
		| "runAgentTool"
	> = {
		openAgentSession: async () => ({ seq: 0, named: false }),
		saveAgentEvents: async (saved) => {
			events.push(...saved);
		},
		nameAgentSession: async ({ title }) => {
			titles.push(title);
		},
		viewPage: async ({ page }) => (page.jobId === null ? { path: page.path, job: null } : VIEWED),
		recordUsage: async (rows) => {
			usage.push(...rows);
		},
		// A failure fails every attempt, as an outage would; an answer is given once.
		askAgent: async () => {
			const next = answers.at(0);
			if (next === undefined) throw new Error("The test has no more answers");
			if (next instanceof Error) throw next;
			answers.shift();
			return next;
		},
		runAgentTool: async ({ tool, input }) => {
			ran.push({ tool, input });
			return { output: { ok: true }, failed: false };
		},
	};
	return { activities, events, ran, titles, usage };
}

/** The blocks kept, in order, by their kind and the text or tool that tells them apart. */
function kinds(events: readonly AgentEvent[]): string[] {
	return events.map(({ block }) => {
		switch (block.kind) {
			case "user-message":
			case "assistant-message":
				return `${block.kind}: ${block.text}`;
			case "tool-call":
				return `tool-call: ${block.tool}`;
			case "tool-result":
				return `tool-result: ${JSON.stringify(block.output)}`;
			case "decision":
				return `decision: ${block.approved}`;
			default:
				return block.kind;
		}
	});
}

/** How often `until` looks, in milliseconds. */
const POLL_MS = 20;

/** How many times `until` and `skipUntil` look: 250 × 20 ms = 5 s of real time for `until`. */
const POLLS = 250;

/** Waits until `done` holds, looking every POLL_MS. */
async function until(done: () => boolean): Promise<void> {
	for (let poll = 0; poll < POLLS && !done(); poll++)
		await new Promise((resolve) => setTimeout(resolve, POLL_MS));
	if (!done()) throw new Error("It never happened");
}

/**
 * Waits until `done` holds, moving the test server's clock on a second between looks: for what
 * the workflow waits for on its own clock, as the waits between an activity's attempts, however
 * late each is set. POLLS looks pass 250 seconds of its time, well short of an idle hour.
 */
async function skipUntil(done: () => boolean): Promise<void> {
	for (let poll = 0; poll < POLLS && !done(); poll++) await env.sleep("1 second");
	if (!done()) throw new Error("It never happened");
}

/**
 * Runs the agent workflow for a fresh session on a worker with these activities, reached as web
 * reaches it: signalWithStart with `first`. `check` runs once it is started; the run is then
 * ended, unless it ended itself.
 */
async function run(
	activities: object,
	first: AgentInput,
	check: (handle: Awaited<ReturnType<typeof start>>, args: AgentArgs) => Promise<void>,
) {
	const worker = await Worker.create({
		connection: env.nativeConnection,
		taskQueue: TASK_QUEUE,
		workflowBundle: { code: bundle },
		activities,
	});
	const args = session();
	await worker.runUntil(async () => {
		const handle = await start(args, first);
		await check(handle, args);
		await waitUntilSettled(handle);
		const { status } = await handle.describe();
		if (status.name === "RUNNING") await handle.terminate("the test is done");
	});
}

/** signalWithStart, as @xhire/workflows/client sends it over the HTTP API. */
function start(args: AgentArgs, input: AgentInput) {
	return env.client.workflow.signalWithStart(AGENT_WORKFLOW, {
		taskQueue: TASK_QUEUE,
		workflowId: agentWorkflowId(args.sessionId),
		args: [args],
		signal: AGENT_SIGNAL,
		signalArgs: [input],
	});
}

describe("the agent workflow", () => {
	it("keeps the recruiter's message and the reply, names the session, and costs the turn", async () => {
		const { activities, events, titles, usage } = stub([says("You have 3 jobs.")]);

		await run(activities, message("How many jobs do we have?"), async (_handle, args) => {
			await until(() => events.length === 2);

			expect(kinds(events)).toEqual([
				"user-message: How many jobs do we have?",
				"assistant-message: You have 3 jobs.",
			]);
			expect(events.map((event) => event.seq)).toEqual([1, 2]);
			expect(titles).toEqual(["How many jobs do we have?"]);
			expect(usage).toEqual([
				expect.objectContaining({
					orgId: args.orgId,
					sessionId: args.sessionId,
					jobId: null,
					phase: "agent",
					task: "agent-turn",
					model: "claude-sonnet-5-5",
					mode: "direct",
					inputTokens: 100,
					outputTokens: 20,
					audioMs: 0,
					characters: 0,
				}),
			]);
		});
	});

	it("keeps each message with the page it was written on, and no job of its own", async () => {
		const { activities, events } = stub([says("Sure."), says("Done.")]);

		await run(activities, message("Fill this job in", JOB_ID), async (handle) => {
			await until(() => events.length === 2);
			await handle.signal(AGENT_SIGNAL, message("And the skills", JOB_ID));
			await until(() => events.length === 4);

			expect(kinds(events)).toEqual([
				"user-message: Fill this job in",
				"assistant-message: Sure.",
				"user-message: And the skills",
				"assistant-message: Done.",
			]);
			expect(events.at(0)?.block).toEqual({
				kind: "user-message",
				text: "Fill this job in",
				page: VIEWED,
			});
		});
	});

	it("takes a message sent twice once", async () => {
		const { activities, events } = stub([says("Hi."), says("Again?")]);
		const hello = message("Hello");

		await run(activities, hello, async (handle) => {
			await until(() => events.length === 2);
			await handle.signal(AGENT_SIGNAL, hello);
			await new Promise((resolve) => setTimeout(resolve, POLL_MS * 10));

			expect(kinds(events)).toEqual(["user-message: Hello", "assistant-message: Hi."]);
		});
	});

	it("runs the model's tool calls and hands it their results, until it answers", async () => {
		const { activities, events, ran } = stub([
			calls("list-jobs", 1),
			says("You have no jobs yet."),
		]);

		await run(activities, message("What jobs do we have?"), async () => {
			await until(() => events.length === 4);

			expect(kinds(events)).toEqual([
				"user-message: What jobs do we have?",
				"tool-call: list-jobs",
				'tool-result: {"ok":true}',
				"assistant-message: You have no jobs yet.",
			]);
			expect(ran).toEqual([{ tool: "list-jobs", input: {} }]);
		});
	});

	it("publishes only once the recruiter approves", async () => {
		const { activities, events, ran } = stub([
			calls("publish-job", 1, { jobId: JOB_ID }),
			says("It's live."),
		]);

		await run(activities, message("Publish it", JOB_ID), async (handle) => {
			await until(() => events.some(({ block }) => block.kind === "tool-call"));
			expect(ran).toEqual([]);

			await handle.signal(AGENT_SIGNAL, { kind: "decision", callId: "toolu_01", approved: true });
			await until(() => events.length === 5);

			expect(kinds(events).slice(1)).toEqual([
				"tool-call: publish-job",
				"decision: true",
				'tool-result: {"ok":true}',
				"assistant-message: It's live.",
			]);
			expect(ran).toEqual([{ tool: "publish-job", input: { jobId: JOB_ID } }]);
		});
	});

	it("runs nothing the recruiter refuses, and tells the model so", async () => {
		const { activities, events, ran } = stub([
			calls("close-job", 1, { jobId: JOB_ID }),
			says("I left it open."),
		]);

		await run(activities, message("Close it"), async (handle) => {
			await until(() => events.some(({ block }) => block.kind === "tool-call"));
			await handle.signal(AGENT_SIGNAL, { kind: "decision", callId: "toolu_01", approved: false });
			await until(() => events.length === 5);

			expect(kinds(events).slice(1)).toEqual([
				"tool-call: close-job",
				"decision: false",
				'tool-result: "The recruiter declined this; nothing was done."',
				"assistant-message: I left it open.",
			]);
			expect(ran).toEqual([]);
		});
	});

	it("counts a message sent instead of a decision as a refusal, and reads it next", async () => {
		const { activities, events, ran } = stub([
			calls("set-budget", 1, { jobId: JOB_ID, assessment: 5 }),
			says("Make it 10, then?"),
		]);

		await run(activities, message("Cap the assessment at 5"), async (handle) => {
			await until(() => events.some(({ block }) => block.kind === "tool-call"));
			await handle.signal(AGENT_SIGNAL, message("No, wait"));
			await until(() => events.length === 6);

			expect(kinds(events).slice(1)).toEqual([
				"tool-call: set-budget",
				"decision: false",
				'tool-result: "The recruiter declined this; nothing was done."',
				"user-message: No, wait",
				"assistant-message: Make it 10, then?",
			]);
			expect(ran).toEqual([]);
		});
	});

	it("ends the turn in an error when the model cannot answer", async () => {
		const { activities, events } = stub([new Error("Claude is overloaded")]);

		await run(activities, message("Hi"), async () => {
			await skipUntil(() => events.length === 2);

			expect(events.at(1)?.block).toEqual({ kind: "error", reason: "failed" });
		});
	});

	it("ends once the session has been quiet for an hour", async () => {
		const { activities, events } = stub([says("Hi.")]);

		await run(activities, message("Hello"), async (handle) => {
			await until(() => events.length === 2);

			await env.sleep("61 minutes");
			await handle.result();

			expect((await handle.describe()).status.name).toBe("COMPLETED");
		});
	});
});
