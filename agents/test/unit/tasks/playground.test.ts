/**
 * The playground's test call as its plan holds it: its prompts on each kind of model, end-call, and
 * its record from its start, on a real SQLite file with our own models and Temporal's HTTP API faked.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { voice } from "@livekit/agents";
import { migratedFile } from "@test/db";
import { job, made, toolOptions } from "@test/livekit";
import {
	DEFAULT_SETUP,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	type TaskMetadata,
	UserIdSchema,
	type VoiceSetup,
} from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { playground } from "@/tasks/playground";

/** The database these tests share, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** OpenAI's Live model, whose voice model calls no tool itself. */
const LIVE: VoiceSetup = { kind: "live", voice: "cinder" };

/** A test call's dispatch, by Galal in English on our pipeline unless said otherwise. */
function dispatch(
	fields: Partial<TaskMetadata<"playground-call">> = {},
): TaskMetadata<"playground-call"> {
	return {
		task: "playground-call",
		deployment: "main",
		callId: PlaygroundCallIdSchema.parse(randomUUID()),
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		caller: { name: "Galal" },
		...fields,
	};
}

/** The plan of a test call, in a job's room, with what the job was told to call later. */
async function prepared(fields: Partial<TaskMetadata<"playground-call">> = {}) {
	const { ctx, later } = job({ name: "playground", people: [] });
	const plan = await playground.prepare(ctx, dispatch(fields));
	return { plan, later };
}

/** A new test call in D1, as web makes it once the tester joins. */
async function createdCall(): Promise<PlaygroundCallId> {
	const id = PlaygroundCallIdSchema.parse(randomUUID());
	await models.playground.create({
		id,
		createdBy: UserIdSchema.parse("7c1e4a92-3d5b-4f6e-8a0c-2b9d1f3e5a7c"),
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		createdAt: Date.now(),
	});
	return id;
}

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify({ runId: "run", started: true }))),
	);
});

describe("instructions", () => {
	it("hold a short system check with the tester by name, in the call's language", async () => {
		const { plan } = await prepared();

		expect(plan.instructions).toContain("on a short test call with a member of\nthe Xhire team");
		expect(plan.instructions).toContain("they mean the tester on this call");
		expect(plan.instructions).toContain("The candidate's first name: Galal.");
		expect(plan.instructions).toContain("Hold the whole call in English");
		expect(plan.instructions).toContain("The whole call takes about 2 minutes.");
		expect(plan.instructions).toContain("Ask 3 short, easy questions, one at a time");
		expect(plan.instructions).toContain("so both voices are recorded");
		expect(plan.instructions).toContain("Then call end-call, and\n   say nothing more.");
	});

	it("leave the tester's name out when their account has none", async () => {
		const { plan } = await prepared({ caller: { name: null } });

		expect(plan.instructions).toContain("The candidate's first name: (not given).");
	});

	it("hold an Arabic call in Arabic", async () => {
		const { plan } = await prepared({ locale: "ar" });

		expect(plan.instructions).toContain("Hold the whole call in Arabic");
		expect(plan.opening).toContain("In Arabic, open the call");
	});

	it("let our pipeline's voice take audio tags, and no other", async () => {
		const pipeline = await prepared();
		const live = await prepared({ voice: LIVE });

		expect(pipeline.plan.instructions).toContain("the voice takes audio tags in square brackets");
		expect(live.plan.instructions).toContain("Never write stage directions");
	});
});

describe("on OpenAI's Live model", () => {
	it("tell its voice to delegate end-call, and its backend to call it", async () => {
		const { plan } = await prepared({ voice: LIVE });

		expect(plan.instructions).toContain("# Ending the call");
		expect(plan.instructions).toContain('delegate\nit instead, in one plain line, "end-call"');
		expect(plan.backend).toContain("# Your job");
		expect(plan.backend).toContain("When a request names end-call, call it.");
	});

	it("leave both out on any other model, which sees the tool itself", async () => {
		const { plan } = await prepared();

		expect(plan.instructions).not.toContain("# Ending the call");
		expect(plan.backend).toBeUndefined();
	});
});

describe("the opening", () => {
	it("opens the call as its first step says, in its language", async () => {
		const { plan } = await prepared();

		expect(plan.opening).toBe(
			'Say only your words to the tester, nothing about this instruction. In English, open the call as step 1 of "How the call goes" says.',
		);
	});
});

describe("the end-call tool", () => {
	it("is the call's one tool", async () => {
		const { plan } = await prepared();

		expect(plan.tools.map(({ id }) => id)).toEqual(["end-call"]);
	});

	it("closes the call once its turn is over, its goodbye said", async () => {
		const { plan } = await prepared();
		const tool = plan.tools.find(({ id }) => id === "end-call");
		if (tool === undefined || !("execute" in tool)) throw new Error("the plan should end calls");
		const addDoneCallback = vi.fn<(callback: () => void) => void>();
		const shutdown = vi.fn();
		const ctx = made(voice.RunContext.prototype, {
			speechHandle: { addDoneCallback },
			session: { shutdown },
		});

		expect(await tool.execute({}, { ...toolOptions(), ctx })).toEqual({ ended: true });

		expect(shutdown).not.toHaveBeenCalled();
		addDoneCallback.mock.calls.at(0)?.at(0)?.();
		expect(shutdown).toHaveBeenCalledWith({ drain: true });
	});
});

describe("once the session starts", () => {
	it("marks the call joined, then ended as it closes, the engine told, for the job to wait for", async () => {
		const callId = await createdCall();
		const { plan, later } = await prepared({ callId });
		const events = new EventEmitter();
		const session = made(voice.AgentSession.prototype, { on: events.on.bind(events) });

		plan.onStart?.(session);
		await vi.waitFor(async () => {
			expect(await models.playground.byId(callId)).toMatchObject({ joinedAt: expect.any(Number) });
		});
		events.emit(voice.AgentSessionEventTypes.Close, { reason: voice.CloseReason.USER_INITIATED });
		await Promise.all(later.shutdown.map((callback) => callback()));

		expect(await models.playground.byId(callId)).toMatchObject({ endedAt: expect.any(Number) });
		/** The workflow's id on main, main:call-playground-…, its colon escaped in the URL. */
		expect(String(vi.mocked(fetch).mock.calls.at(0)?.at(0))).toMatch(
			new RegExp(`/workflows/main%3Acall-playground-${callId}/signal-with-start/call-ended$`),
		);
	});
});
