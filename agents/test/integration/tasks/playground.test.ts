/**
 * The playground's test call on a real room on the local LiveKit and a real D1 file, Temporal's HTTP
 * API faked (test/temporal.ts), as main.ts runs it: the plan prepared from the dispatch, its record
 * from the session's start to its close, and end-call. Needs the local LiveKit running.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { log, voice } from "@livekit/agents";
import { type Room, RoomEvent } from "@livekit/rtc-node";
import { migratedFile } from "@test/db";
import { jobOf, joined, made, toolOptions } from "@test/livekit";
import { type FakeTemporal, fakeTemporal } from "@test/temporal";
import {
	DEFAULT_SETUP,
	INTERVIEW_TOPIC,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	type TaskMetadata,
	UserIdSchema,
} from "@xhire/common";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { models } from "@/database";
import { prepareTask } from "@/tasks";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** How long a message may take to arrive, in ms. */
const ARRIVAL_MS = 10_000;

/** The name of the room the agent and the tester join. */
const ROOM = `integration-${randomUUID()}`;

/** The agent's room. */
let room: Room;

/** A test call's dispatch, by Galal in Arabic on Live, as the tester may pick it. */
function dispatch(callId: PlaygroundCallId): TaskMetadata<"playground-call"> {
	return {
		task: "playground-call",
		deployment: "main",
		callId,
		locale: "ar",
		voice: { kind: "live", voice: "cinder" },
		container: null,
		caller: { name: "Galal" },
	};
}

/** A new test call in D1, as web makes it once the tester joins. */
async function createdCall(): Promise<PlaygroundCallId> {
	const id = PlaygroundCallIdSchema.parse(randomUUID());
	await models.playground.create({
		id,
		createdBy: UserIdSchema.parse("7c1e4a92-3d5b-4f6e-8a0c-2b9d1f3e5a7c"),
		locale: "ar",
		voice: DEFAULT_SETUP,
		container: null,
		createdAt: Date.now(),
	});
	return id;
}

beforeAll(async () => {
	room = await joined(ROOM, "agent");
});

afterAll(async () => {
	await room.disconnect();
});

/** Temporal's HTTP API, faked afresh for each test (test/temporal.ts). */
let temporal: FakeTemporal;

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	temporal = fakeTemporal();
});

it("prepares the call from its dispatch: Arabic, by name, end-call delegated on Live", async () => {
	const plan = await prepareTask(jobOf(room).ctx, dispatch(await createdCall()));

	expect(plan.instructions).toContain("Hold the whole call in Arabic");
	expect(plan.instructions).toContain("The candidate's first name: Galal.");
	expect(plan.instructions).toContain("# Ending the call");
	expect(plan.backend).toContain("When a request names end-call, call it.");
	expect(plan.tools.map((tool) => tool.id)).toEqual(["end-call"]);
});

it("keeps the call from its start to its close, the engine told, and end-call closes it", async () => {
	const error = vi.spyOn(log(), "error");
	const callId = await createdCall();
	const job = jobOf(room);
	const plan = await prepareTask(job.ctx, dispatch(callId));
	const events = new EventEmitter();
	const shutdown = vi.fn(() => events.emit(voice.AgentSessionEventTypes.Close, {}));
	const session = made(voice.AgentSession.prototype, { on: events.on.bind(events), shutdown });
	const tool = plan.tools.find(({ id }) => id === "end-call");
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should end calls");
	/** The turn the model calls end-call in, which plays out its goodbye before it is done. */
	const turn = { addDoneCallback: (done: () => void) => done() };
	const ctx = made(voice.RunContext.prototype, { speechHandle: turn, session });

	/** What the tester's page hears on INTERVIEW_TOPIC, from the room as they join it. */
	const tester = await joined(ROOM, "tester");
	const messages: unknown[] = [];
	tester.on(RoomEvent.DataReceived, (payload, _from, _kind, topic) => {
		if (topic === INTERVIEW_TOPIC) messages.push(JSON.parse(new TextDecoder().decode(payload)));
	});

	plan.onStart?.(session);
	await vi.waitFor(async () => {
		expect(await models.playground.byId(callId)).toMatchObject({ joinedAt: expect.any(Number) });
	});
	expect(await tool.execute({}, { ...toolOptions(), ctx })).toEqual({ ended: true });
	await job.shutdown();

	await vi.waitFor(() => expect(messages).toEqual([{ kind: "ended", reason: "covered" }]), {
		timeout: ARRIVAL_MS,
	});
	await tester.disconnect();
	expect(shutdown).toHaveBeenCalledWith({ drain: true });
	expect(await models.playground.byId(callId)).toMatchObject({ endedAt: expect.any(Number) });
	expect(temporal.readSignals()).toEqual([
		{
			workflowId: `main:call-playground-${callId}`,
			signal: "call-ended",
			type: "call-playground",
			input: {},
		},
	]);
	expect(error).not.toHaveBeenCalled();
});
