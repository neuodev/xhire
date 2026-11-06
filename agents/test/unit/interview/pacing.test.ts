import { DatabaseSync } from "node:sqlite";
import { AgentSession, log } from "@livekit/agents";
import { Room } from "@livekit/rtc-node";
import { migratedFile, seededInvitation } from "@test/db";
import { jobOf, made } from "@test/livekit";
import { INTERVIEW_TOPIC, type InterviewId, newInterviewId } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { buildClock, buildStopwatch, MINUTE_MS } from "@/interview/clock";
import { CLOCK_SYNC_MS, loadStopwatch, scheduleCallClose, syncClock } from "@/interview/pacing";

/**
 * Keeping a call to its time: a real SQLite file and our own models, the session and the room LiveKit's
 * in all this module reads of them, and time faked to step through the limit.
 */

/** The database these tests share, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** When the call opened, in ms since the epoch: 2026-10-31 12:00 UTC. */
const OPENED = Date.UTC(2026, 9, 31, 12);

/** Has D1 refuse to end this interview, as an outage would, with no local module stood in for. */
function refuseToEnd(interviewId: InterviewId): void {
	const sqlite = new DatabaseSync(FILE);
	sqlite.exec(
		`CREATE TRIGGER refuse_end BEFORE UPDATE OF status ON interviews WHEN old.id = '${interviewId}' BEGIN SELECT RAISE(ABORT, 'D1 is away'); END`,
	);
	sqlite.close();
}

/** Marks the interview started at `at`, as its first question does. */
function startInterview(interviewId: InterviewId, at: number): void {
	const sqlite = new DatabaseSync(FILE);
	sqlite.prepare("UPDATE interviews SET started_at = ? WHERE id = ?").run(at, interviewId);
	sqlite.close();
}

/** A room that keeps what the call is told, and a job in it. */
function callRoom() {
	const publishData = vi.fn(async () => {});
	const room = made(Room.prototype, { localParticipant: { publishData } });
	return { publishData, ...jobOf(room) };
}

/**
 * A call of a seeded interview, kept to a 15-minute clock with `talkedMs` talked before it, running
 * from the call's opening, or still until its first question when `started` is false.
 */
function scheduleCall(talkedMs: number, started = true) {
	const seeded = seededInvitation(FILE);
	const { ctx, shutdown, publishData } = callRoom();
	const generateReply = vi.fn();
	const close = vi.fn();
	const session = made(AgentSession.prototype, { generateReply, shutdown: close });
	const startedAt = started ? OPENED : null;
	const clock = buildClock({ minutes: 15, stopwatch: buildStopwatch({ talkedMs, startedAt }) });
	scheduleCallClose({
		ctx,
		session,
		clock,
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
	});
	return { id: seeded.interviewId, clock, generateReply, close, publishData, shutdown };
}

/** The clock messages the call was told, as the ms left each said. */
function readToldRemaining(publishData: ReturnType<typeof vi.fn>): number[] {
	return publishData.mock.calls.map((call) => {
		const [bytes] = call;
		return JSON.parse(new TextDecoder().decode(bytes)).remaining;
	});
}

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
	vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(JSON.stringify({ runId: "run" }))),
	);
	vi.useFakeTimers({
		now: OPENED,
		toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
	});
});

afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe("scheduleCallClose", () => {
	it("asks the model to close at the limit, not before", async () => {
		const call = scheduleCall(0);

		await vi.advanceTimersByTimeAsync(15 * MINUTE_MS - 1);
		expect(call.generateReply).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		expect(call.generateReply).toHaveBeenCalledOnce();
		expect(call.generateReply).toHaveBeenCalledWith({
			instructions: expect.stringContaining("call it with out-of-time"),
		});
		expect(call.close).not.toHaveBeenCalled();
	});

	it("counts the time talked before the call: 15 − 9 = 6 minutes to the limit", async () => {
		const call = scheduleCall(9 * MINUTE_MS);

		await vi.advanceTimersByTimeAsync(6 * MINUTE_MS);

		expect(call.generateReply).toHaveBeenCalledOnce();
	});

	it("goes on when the model cannot be asked, as the end does not depend on it", async () => {
		const warn = vi.spyOn(log(), "warn").mockImplementation(() => {});
		const call = scheduleCall(0);
		call.generateReply.mockImplementation(() => {
			throw new Error("closed");
		});

		await vi.advanceTimersByTimeAsync(15 * MINUTE_MS);

		expect(warn).toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2 * MINUTE_MS);
		await vi.waitFor(() => expect(call.close).toHaveBeenCalled());
	});

	it("ends the call itself 2 minutes past the limit, without asking the model", async () => {
		const call = scheduleCall(0);

		await vi.advanceTimersByTimeAsync(17 * MINUTE_MS - 1);
		expect(call.close).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		await vi.waitFor(() => expect(call.close).toHaveBeenCalledWith({ drain: false }));

		expect(call.generateReply).toHaveBeenCalledOnce();
		expect(await models.interviews.get(call.id)).toMatchObject({
			status: "completed",
			endReason: "out-of-time",
		});
		expect(call.publishData).toHaveBeenCalledWith(
			new TextEncoder().encode(JSON.stringify({ kind: "ended", reason: "out-of-time" })),
			{ reliable: true, topic: INTERVIEW_TOPIC },
		);
	});

	it("closes the call even when the end cannot be written, for the engine to end it", async () => {
		const error = vi.spyOn(log(), "error").mockImplementation(() => {});
		const call = scheduleCall(0);
		refuseToEnd(call.id);

		await vi.advanceTimersByTimeAsync(17 * MINUTE_MS);

		await vi.waitFor(() => expect(call.close).toHaveBeenCalledWith({ drain: false }));
		expect(error).toHaveBeenCalled();
		expect(await models.interviews.get(call.id)).toMatchObject({ status: "invited" });
	});

	it("asks at once, and ends in 2 minutes, with no time left", async () => {
		const call = scheduleCall(15 * MINUTE_MS);

		await vi.advanceTimersByTimeAsync(0);
		expect(call.generateReply).toHaveBeenCalledOnce();

		await vi.advanceTimersByTimeAsync(2 * MINUTE_MS);
		await vi.waitFor(() => expect(call.close).toHaveBeenCalled());
	});

	it("counts from the first question: asked at 3 + 15, ended at 3 + 17", async () => {
		const call = scheduleCall(0, false);

		await vi.advanceTimersByTimeAsync(3 * MINUTE_MS);
		call.clock.stopwatch.start(Date.now());

		await vi.advanceTimersByTimeAsync(15 * MINUTE_MS - 1);
		expect(call.generateReply).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(1);
		expect(call.generateReply).toHaveBeenCalledOnce();

		/** At minute 17, where the cap of a call never started would have closed it: still open. */
		expect(call.close).not.toHaveBeenCalled();
		await vi.advanceTimersByTimeAsync(2 * MINUTE_MS);
		await vi.waitFor(() => expect(call.close).toHaveBeenCalledWith({ drain: false }));
		expect(await models.interviews.get(call.id)).toMatchObject({ endReason: "out-of-time" });
	});

	it("closes a call that never reaches its first question after 15 + 2 minutes, the interview left open", async () => {
		const call = scheduleCall(0, false);

		await vi.advanceTimersByTimeAsync(17 * MINUTE_MS - 1);
		expect(call.close).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		expect(call.close).toHaveBeenCalledWith({ drain: false });
		expect(call.generateReply).not.toHaveBeenCalled();
		expect(await models.interviews.get(call.id)).toMatchObject({ status: "invited" });
	});

	it("does nothing once the call has closed", async () => {
		const call = scheduleCall(0);
		const never = scheduleCall(0, false);

		await call.shutdown();
		await never.shutdown();
		await vi.advanceTimersByTimeAsync(17 * MINUTE_MS);

		expect(call.generateReply).not.toHaveBeenCalled();
		expect(call.close).not.toHaveBeenCalled();
		expect(never.close).not.toHaveBeenCalled();
	});
});

describe("syncClock", () => {
	it("tells the call nothing until the first question, then the time left every 5 s", async () => {
		const { ctx, publishData } = callRoom();
		const stopwatch = buildStopwatch({ talkedMs: 0, startedAt: null });
		syncClock(ctx, buildClock({ minutes: 15, stopwatch }));

		await vi.advanceTimersByTimeAsync(3 * CLOCK_SYNC_MS);
		expect(publishData).not.toHaveBeenCalled();

		stopwatch.start(Date.now());
		await vi.advanceTimersByTimeAsync(0);
		await vi.advanceTimersByTimeAsync(CLOCK_SYNC_MS);
		expect(readToldRemaining(publishData)).toEqual([
			15 * MINUTE_MS,
			15 * MINUTE_MS - CLOCK_SYNC_MS,
		]);
		expect(publishData).toHaveBeenCalledWith(expect.any(Uint8Array), {
			reliable: true,
			topic: INTERVIEW_TOPIC,
		});
	});

	it("tells the call at once when the interview started in an earlier call, and stops as it closes", async () => {
		const { ctx, publishData, shutdown } = callRoom();
		const stopwatch = buildStopwatch({ talkedMs: 9 * MINUTE_MS, startedAt: OPENED });
		syncClock(ctx, buildClock({ minutes: 15, stopwatch }));

		await vi.advanceTimersByTimeAsync(0);
		expect(readToldRemaining(publishData)).toEqual([6 * MINUTE_MS]);

		await shutdown();
		await vi.advanceTimersByTimeAsync(3 * CLOCK_SYNC_MS);
		expect(publishData).toHaveBeenCalledOnce();
	});
});

describe("loadStopwatch", () => {
	it("is still before the first question, whatever the calls before it talked", async () => {
		const seeded = seededInvitation(FILE);
		await models.interviews.saveSession({
			roomSid: `RM_${seeded.interviewId}`,
			interviewId: seeded.interviewId,
			openedAt: OPENED,
			seenAt: OPENED + 4 * MINUTE_MS,
			closeReason: null,
		});

		const stopwatch = await loadStopwatch(seeded.interviewId);

		expect(stopwatch.isRunning()).toBe(false);
		expect(stopwatch.readMsUsed()).toBe(0);
	});

	it("runs from now for an interview started before, with what its calls talked since its start", async () => {
		const seeded = seededInvitation(FILE);
		/** A call of 6 minutes whose first question came 1 minute in, then one of 3: 5 + 3 = 8. */
		const sessions = [
			{ roomSid: `RM_1_${seeded.interviewId}`, openedAt: OPENED, minutes: 6 },
			{ roomSid: `RM_2_${seeded.interviewId}`, openedAt: OPENED + 60 * MINUTE_MS, minutes: 3 },
		];
		for (const session of sessions)
			await models.interviews.saveSession({
				roomSid: session.roomSid,
				interviewId: seeded.interviewId,
				openedAt: session.openedAt,
				seenAt: session.openedAt + session.minutes * MINUTE_MS,
				closeReason: null,
			});
		startInterview(seeded.interviewId, OPENED + MINUTE_MS);

		const stopwatch = await loadStopwatch(seeded.interviewId);
		expect(stopwatch.isRunning()).toBe(true);
		expect(stopwatch.readMsUsed()).toBe(8 * MINUTE_MS);

		vi.setSystemTime(OPENED + 2 * MINUTE_MS);
		expect(stopwatch.readMsUsed()).toBe(10 * MINUTE_MS);
	});

	it("refuses an interview that does not exist, rather than giving it a full clock", async () => {
		const missing = newInterviewId();

		await expect(loadStopwatch(missing)).rejects.toThrow(`There is no interview ${missing}`);
	});
});
