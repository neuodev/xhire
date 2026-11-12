/**
 * A playground call kept in D1 and handed to the engine: a real SQLite file and our own models, the
 * session a LiveKit one in all this module reads of it, its Close event, Temporal's HTTP API faked,
 * and time faked to read when each step was marked.
 */
import { randomUUID } from "node:crypto";
import { EventEmitter } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { log, voice } from "@livekit/agents";
import { migratedFile } from "@test/db";
import { made } from "@test/livekit";
import {
	DEFAULT_SETUP,
	type Deployment,
	type PlaygroundCallId,
	PlaygroundCallIdSchema,
	safe,
	UserIdSchema,
} from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { announcePlaygroundEnd, trackPlaygroundSession } from "@/playground/session";

/** The database these tests share, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** When the call's session starts, in ms since the epoch. */
const STARTED_AT = 1_790_000_004_000;

/** How long the call lasts, in ms: 3 minutes. */
const CALL_MS = 180_000;

/** The longest telling the workflow is retried for, in ms: 1 + 2 + 4 + 8 s (END_RETRY). */
const RETRIES_MS = 15_000;

/** A test call's id, new each time, as web makes one. */
function newCallId(): PlaygroundCallId {
	return PlaygroundCallIdSchema.parse(randomUUID());
}

/** A new test call, made by web as the tester joins, its steps all still to come. */
async function createdCall(): Promise<PlaygroundCallId> {
	const id = newCallId();
	await models.playground.create({
		id,
		createdBy: UserIdSchema.parse("7c1e4a92-3d5b-4f6e-8a0c-2b9d1f3e5a7c"),
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		createdAt: STARTED_AT - 1_000,
	});
	return id;
}

/**
 * A started session being tracked for the call, a call on `deployment` (main unless said), what
 * fires its Close, and what its job waits for.
 */
function track(callId: PlaygroundCallId, deployment: Deployment = "main") {
	const events = new EventEmitter();
	const session = made(voice.AgentSession.prototype, { on: events.on.bind(events) });
	const closings: Promise<void>[] = [];
	trackPlaygroundSession({
		session,
		callId,
		deployment,
		onClose: (closing) => closings.push(closing),
	});
	return { events, closings };
}

/** Fires the session's Close, and waits for what the job waits for. */
async function close(tracked: ReturnType<typeof track>): Promise<void> {
	tracked.events.emit(voice.AgentSessionEventTypes.Close, {
		reason: voice.CloseReason.USER_INITIATED,
	});
	await Promise.all(tracked.closings);
}

/**
 * Runs `body` with the playground's table out of the way, so every write to it fails, then puts it
 * back for the tests after.
 */
async function withoutTable(body: () => Promise<void>): Promise<void> {
	const sqlite = new DatabaseSync(FILE);
	sqlite.exec("ALTER TABLE playground_calls RENAME TO playground_calls_away");
	const ran = await safe(body());
	sqlite.exec("ALTER TABLE playground_calls_away RENAME TO playground_calls");
	sqlite.close();
	ran.unwrap();
}

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify({ runId: "run", started: true }))),
	);
	vi.useFakeTimers({ now: STARTED_AT, toFake: ["Date"] });
	return () => {
		vi.useRealTimers();
	};
});

describe("trackPlaygroundSession", () => {
	it("marks the call joined as its session starts", async () => {
		const callId = await createdCall();

		track(callId);

		await vi.waitFor(async () => {
			expect(await models.playground.byId(callId)).toMatchObject({
				joinedAt: STARTED_AT,
				endedAt: null,
			});
		});
	});

	it("marks the call ended as it closes, then tells its workflow, for its job to wait for", async () => {
		const callId = await createdCall();
		const tracked = track(callId);
		vi.setSystemTime(STARTED_AT + CALL_MS);

		await close(tracked);

		expect(tracked.closings).toHaveLength(1);
		expect(await models.playground.byId(callId)).toMatchObject({
			joinedAt: STARTED_AT,
			endedAt: STARTED_AT + CALL_MS,
		});
		expect(fetch).toHaveBeenCalledOnce();
		const url = vi.mocked(fetch).mock.calls.at(0)?.at(0);
		/** The workflow's id on main, main:call-playground-…, its colon escaped in the URL. */
		expect(String(url)).toMatch(
			new RegExp(`/workflows/main%3Acall-playground-${callId}/signal-with-start/call-ended$`),
		);
	});

	it("tells a preview call's workflow, on preview, as it closes", async () => {
		const callId = await createdCall();

		await close(track(callId, "preview"));

		const url = vi.mocked(fetch).mock.calls.at(0)?.at(0);
		expect(String(url)).toMatch(
			new RegExp(`/workflows/preview%3Acall-playground-${callId}/signal-with-start/call-ended$`),
		);
	});

	it("keeps the first times when the tester joins again", async () => {
		const callId = await createdCall();
		await close(track(callId));
		vi.setSystemTime(STARTED_AT + CALL_MS);

		await close(track(callId));

		expect(await models.playground.byId(callId)).toMatchObject({
			joinedAt: STARTED_AT,
			endedAt: STARTED_AT,
		});
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it("logs each mark that fails, and still tells the workflow the call ended", async () => {
		const warn = vi.spyOn(log(), "warn");
		const callId = await createdCall();

		await withoutTable(async () => {
			const tracked = track(callId);
			await vi.waitFor(() =>
				expect(warn).toHaveBeenCalledWith(
					expect.objectContaining({ callId }),
					"could not mark the call joined",
				),
			);
			await close(tracked);
		});

		expect(warn).toHaveBeenCalledWith(
			expect.objectContaining({ callId }),
			"could not mark the call ended",
		);
		expect(fetch).toHaveBeenCalledOnce();
	});
});

describe("announcePlaygroundEnd", () => {
	it("tries again while Temporal is away, and goes through once it is back", async () => {
		vi.useFakeTimers({ now: STARTED_AT });
		vi.mocked(fetch).mockResolvedValueOnce(new Response("unavailable", { status: 503 }));
		const callId = newCallId();

		const announcing = announcePlaygroundEnd({ callId, deployment: "main" });
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await announcing;

		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it("logs an end it could not tell after every attempt, and the job still ends", async () => {
		vi.useFakeTimers({ now: STARTED_AT });
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("unavailable", { status: 503 })),
		);
		const error = vi.spyOn(log(), "error");
		const callId = newCallId();

		const announcing = announcePlaygroundEnd({ callId, deployment: "preview" });
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await announcing;

		expect(fetch).toHaveBeenCalledTimes(5);
		expect(error).toHaveBeenCalledWith(
			expect.objectContaining({ callId }),
			"could not tell the call playground's workflow",
		);
	});
});
