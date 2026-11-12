/**
 * A playground call kept in a real D1 file and handed to Temporal, whose HTTP API is faked
 * (test/temporal.ts): the session a LiveKit one in all this module reads of it, and its Close event.
 * The workflow is told for a call of its own each run.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { log, voice } from "@livekit/agents";
import { migratedFile } from "@test/db";
import { made } from "@test/livekit";
import { type FakeTemporal, fakeTemporal } from "@test/temporal";
import {
	DEFAULT_SETUP,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	safe,
	UserIdSchema,
} from "@xhire/common";
import { beforeEach, expect, it, vi } from "vitest";

/** The database these tests share, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The longest telling the workflow is retried for, in ms: 1 + 2 + 4 + 8 s (END_RETRY). */
const RETRIES_MS = 15_000;

/** The modules under test and the models, imported anew, so each is made from the environment now. */
async function freshModules() {
	vi.resetModules();
	const [session, database] = await Promise.all([
		import("@/playground/session"),
		import("@/database"),
	]);
	return { trackPlaygroundSession: session.trackPlaygroundSession, models: database.models };
}

/** A new test call in the file, as web makes it once the tester joins. */
async function createdCall(
	models: Awaited<ReturnType<typeof freshModules>>["models"],
): Promise<PlaygroundCallId> {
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

/**
 * A started session tracked for the call, a main one, as the local stack is main alone, closed once
 * the test fires its Close.
 */
function sessionFor(
	trackPlaygroundSession: Awaited<ReturnType<typeof freshModules>>["trackPlaygroundSession"],
	callId: PlaygroundCallId,
) {
	const events = new EventEmitter();
	const session = made(voice.AgentSession.prototype, { on: events.on.bind(events) });
	const closings: Promise<void>[] = [];
	trackPlaygroundSession({
		session,
		callId,
		deployment: "main",
		onClose: (closing) => closings.push(closing),
	});
	const close = async () => {
		events.emit(voice.AgentSessionEventTypes.Close, { reason: voice.CloseReason.USER_INITIATED });
		await Promise.all(closings);
	};
	return { close };
}

/** Temporal's HTTP API, faked afresh for each test (test/temporal.ts). */
let temporal: FakeTemporal;

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	temporal = fakeTemporal();
});

it("marks the call joined, then ended, and tells its workflow on main's deployment", async () => {
	const error = vi.spyOn(log(), "error");
	const { trackPlaygroundSession, models } = await freshModules();
	const callId = await createdCall(models);

	const call = sessionFor(trackPlaygroundSession, callId);
	await vi.waitFor(async () => {
		expect(await models.playground.byId(callId)).toMatchObject({ joinedAt: expect.any(Number) });
	});
	await call.close();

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

it("logs what it could not keep or tell, and the job still ends", async () => {
	vi.stubEnv("TEMPORAL_API_KEY", "");
	const warn = vi.spyOn(log(), "warn");
	const error = vi.spyOn(log(), "error");
	const { trackPlaygroundSession, models } = await freshModules();
	const callId = await createdCall(models);
	/** The playground's table out of the way, so every mark fails, put back after. */
	const sqlite = new DatabaseSync(FILE);
	sqlite.exec("ALTER TABLE playground_calls RENAME TO playground_calls_away");
	vi.useFakeTimers();

	const ran = await safe(async () => {
		const call = sessionFor(trackPlaygroundSession, callId);
		const closing = call.close();
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await closing;
	});
	vi.useRealTimers();
	sqlite.exec("ALTER TABLE playground_calls_away RENAME TO playground_calls");
	sqlite.close();
	ran.unwrap();

	expect(warn).toHaveBeenCalledWith(
		expect.objectContaining({ callId }),
		"could not mark the call joined",
	);
	expect(warn).toHaveBeenCalledWith(
		expect.objectContaining({ callId }),
		"could not mark the call ended",
	);
	expect(error).toHaveBeenCalledWith(
		expect.objectContaining({ callId }),
		"could not tell the call playground's workflow",
	);
});
