import { EventEmitter } from "node:events";
import { log, voice } from "@livekit/agents";
import { migratedFile, seededInvitation } from "@test/db";
import { made } from "@test/livekit";
import { ApplicationIdSchema, type InterviewId, newInterviewId } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { trackSession } from "@/interview/session";

/**
 * A call's session kept in D1: a real SQLite file and our own models, the session a LiveKit one in all
 * this module reads of it, its Close event, and time faked to step through the heartbeat.
 */

/** The database these tests share, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** The heartbeat, in ms, as session.ts has it. */
const HEARTBEAT_MS = 30_000;

/** The longest the hint is retried for, in ms: 1 + 2 + 4 + 8 s (session.ts, HINT_RETRY). */
const RETRIES_MS = 15_000;

/** When the call opens, in ms since the epoch. */
const OPENED_AT = 1_000_000;

/** The application the interviews belong to, as the workflow is told it. */
const APPLICATION_ID = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** A session being tracked for the interview, what fires its Close, and what its job waits for. */
function track(interviewId: InterviewId) {
	const events = new EventEmitter();
	const session = made(voice.AgentSession.prototype, { on: events.on.bind(events) });
	const closings: Promise<void>[] = [];
	trackSession({
		session,
		applicationId: APPLICATION_ID,
		interviewId,
		roomSid: `RM_${interviewId}`,
		onClose: (closing) => closings.push(closing),
	});
	return { events, closings };
}

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify({ runId: "run" }))),
	);
	vi.useFakeTimers({ now: OPENED_AT, toFake: ["setInterval", "clearInterval", "Date"] });
	return () => {
		vi.useRealTimers();
	};
});

describe("trackSession", () => {
	it("writes the session at its start", async () => {
		const seeded = seededInvitation(FILE);

		track(seeded.interviewId);

		await vi.waitFor(async () => {
			expect(await models.interviews.readSessions(seeded.interviewId)).toMatchObject([
				{ openedAt: OPENED_AT, seenAt: OPENED_AT, closeReason: null },
			]);
		});
	});

	it("says it is still going at every heartbeat, the first moment kept", async () => {
		const seeded = seededInvitation(FILE);
		track(seeded.interviewId);

		await vi.advanceTimersByTimeAsync(2 * HEARTBEAT_MS);

		await vi.waitFor(async () => {
			expect(await models.interviews.readSessions(seeded.interviewId)).toMatchObject([
				{ openedAt: OPENED_AT, seenAt: OPENED_AT + 2 * HEARTBEAT_MS, closeReason: null },
			]);
		});
	});

	it.each([
		[voice.CloseReason.PARTICIPANT_DISCONNECTED, "participant-disconnected"],
		[voice.CloseReason.ERROR, "error"],
		[voice.CloseReason.JOB_SHUTDOWN, "job-shutdown"],
		[voice.CloseReason.USER_INITIATED, "user-initiated"],
		["something of the job's own", "error"],
	] as const)(
		"writes why it closed, for its job to wait for: %s → %s",
		async (reason, closeReason) => {
			const seeded = seededInvitation(FILE);
			const tracked = track(seeded.interviewId);

			await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
			tracked.events.emit(voice.AgentSessionEventTypes.Close, { reason });
			await Promise.all(tracked.closings);

			expect(tracked.closings).toHaveLength(1);
			await vi.waitFor(async () => {
				expect(await models.interviews.readSessions(seeded.interviewId)).toMatchObject([
					{ seenAt: OPENED_AT + HEARTBEAT_MS, closeReason },
				]);
			});
		},
	);

	it("stops the heartbeat once closed", async () => {
		const seeded = seededInvitation(FILE);
		const tracked = track(seeded.interviewId);

		tracked.events.emit(voice.AgentSessionEventTypes.Close, {
			reason: voice.CloseReason.PARTICIPANT_DISCONNECTED,
		});
		await Promise.all(tracked.closings);
		await vi.advanceTimersByTimeAsync(5 * HEARTBEAT_MS);

		await vi.waitFor(async () => {
			expect(await models.interviews.readSessions(seeded.interviewId)).toMatchObject([
				{ seenAt: OPENED_AT, closeReason: "participant-disconnected" },
			]);
		});
	});

	it("tells the workflow to look as it closes, and only then", async () => {
		const seeded = seededInvitation(FILE);
		const tracked = track(seeded.interviewId);
		await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
		expect(fetch).not.toHaveBeenCalled();

		tracked.events.emit(voice.AgentSessionEventTypes.Close, {
			reason: voice.CloseReason.PARTICIPANT_DISCONNECTED,
		});
		await Promise.all(tracked.closings);

		expect(fetch).toHaveBeenCalledTimes(1);
		const url = vi.mocked(fetch).mock.calls.at(0)?.at(0);
		expect(String(url)).toMatch(/\/signal-with-start\/interview-changed$/);
	});

	it("logs a look it could not ask for, and the job still ends", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("unavailable", { status: 503 })),
		);
		const error = vi.spyOn(log(), "error");
		vi.useRealTimers();
		vi.useFakeTimers({ now: OPENED_AT });
		const seeded = seededInvitation(FILE);
		const tracked = track(seeded.interviewId);

		tracked.events.emit(voice.AgentSessionEventTypes.Close, {
			reason: voice.CloseReason.ERROR,
		});
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await Promise.all(tracked.closings);

		expect(error).toHaveBeenCalled();
	});

	it("logs a write that fails, and the call goes on", async () => {
		const warn = vi.spyOn(log(), "warn");

		/** No such interview, so the foreign key refuses every write. */
		track(newInterviewId());

		await vi.waitFor(() => expect(warn).toHaveBeenCalled());
	});
});
