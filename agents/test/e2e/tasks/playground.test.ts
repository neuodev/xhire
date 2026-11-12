/**
 * A whole playground test call as main.ts runs it, on the local LiveKit, a real D1 file, the local
 * bucket and the local Temporal: a tester in the room, the agent joining with the plan its dispatch
 * names, the call's record filed in the playground's folder, the call marked joined once the session
 * starts, then end-call closing it, which marks it ended and starts its workflow. The test calls
 * end-call as the model would, so no paid model is called. Needs the local stack running.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { log, voice } from "@livekit/agents";
import type { Room } from "@livekit/rtc-node";
import { migratedFile } from "@test/db";
import { jobOf, joined, made, toolOptions } from "@test/livekit";
import { readObject } from "@test/r2";
import {
	DEFAULT_SETUP,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	type TaskMetadata,
	UserIdSchema,
} from "@xhire/common";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";

import { buildCallArchive, buildCallFolder } from "@/archive";
import { models } from "@/database";
import { prepareTask } from "@/tasks";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The room the call is held in, fresh each run, and who is in it. */
const ROOM = `e2e-${randomUUID()}`;
let tester: Room;
let agent: Room;

/** A test call's dispatch, by Galal in English on our pipeline, as web sends it. */
function dispatch(callId: PlaygroundCallId): TaskMetadata<"playground-call"> {
	return {
		task: "playground-call",
		deployment: "main",
		callId,
		locale: "en",
		voice: DEFAULT_SETUP,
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
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		createdAt: Date.now(),
	});
	return id;
}

beforeAll(async () => {
	tester = await joined(ROOM, "tester");
	agent = await joined(ROOM, "agent");
});

afterAll(async () => {
	await Promise.all([tester, agent].map((room) => room.disconnect()));
});

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
});

it("holds a test call from its dispatch to its close, its record filed in its own folder", async () => {
	const error = vi.spyOn(log(), "error");
	const callId = await createdCall();
	const metadata = dispatch(callId);
	const job = jobOf(agent);
	const roomSid = await agent.getSid();

	const plan = await prepareTask(job.ctx, metadata);
	const archive = buildCallArchive({ folder: buildCallFolder(metadata), room: roomSid });
	archive.storeRequest(JSON.stringify({ instructions: plan.instructions }));

	/** The agent's session, which end-call shuts down, closing it as LiveKit does. */
	const events = new EventEmitter();
	const shutdown = vi.fn(() => events.emit(voice.AgentSessionEventTypes.Close, {}));
	const session = made(voice.AgentSession.prototype, { on: events.on.bind(events), shutdown });
	plan.onStart?.(session);
	await vi.waitFor(async () => {
		expect(await models.playground.byId(callId)).toMatchObject({ joinedAt: expect.any(Number) });
	});

	const tool = plan.tools.find(({ id }) => id === "end-call");
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should end calls");
	const ctx = made(voice.RunContext.prototype, {
		speechHandle: { addDoneCallback: (done: () => void) => done() },
		session,
	});
	expect(await tool.execute({}, { ...toolOptions(), ctx })).toEqual({ ended: true });
	await job.shutdown();

	expect(await models.playground.byId(callId)).toMatchObject({ endedAt: expect.any(Number) });
	await vi.waitFor(async () => {
		const request = await readObject(`playground/calls/${callId}/request-${roomSid}.json`);
		expect(request.body).toContain("on a short test call");
	});
	expect(error).not.toHaveBeenCalled();
});
