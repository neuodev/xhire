import { DatabaseSync } from "node:sqlite";
import { AgentSession, log } from "@livekit/agents";
import { Room } from "@livekit/rtc-node";
import { migratedFile, seededInvitation } from "@test/db";
import { jobOf, made } from "@test/livekit";
import { INTERVIEW_TOPIC, type InterviewId, newInterviewId } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { buildClock, MINUTE_MS } from "@/interview/clock";
import { readTimeTalked, scheduleCallClose } from "@/interview/pacing";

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

/** A call of a seeded interview, kept to a clock with `talkedMs` talked before it. */
function scheduleCall(talkedMs: number) {
	const seeded = seededInvitation(FILE);
	const publishData = vi.fn(async () => {});
	const room = made(Room.prototype, { localParticipant: { publishData } });
	const { ctx, shutdown } = jobOf(room);
	const generateReply = vi.fn();
	const close = vi.fn();
	const session = made(AgentSession.prototype, { generateReply, shutdown: close });
	const clock = buildClock({ minutes: 15, talkedMs, openedAt: OPENED });
	scheduleCallClose({
		ctx,
		session,
		clock,
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
	});
	return { id: seeded.interviewId, generateReply, close, publishData, shutdown };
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
		toFake: ["setTimeout", "clearTimeout", "Date"],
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

	it("does neither once the call has closed", async () => {
		const call = scheduleCall(0);

		await call.shutdown();
		await vi.advanceTimersByTimeAsync(17 * MINUTE_MS);

		expect(call.generateReply).not.toHaveBeenCalled();
		expect(call.close).not.toHaveBeenCalled();
	});
});

describe("readTimeTalked", () => {
	it("reads nothing before the first call, then the sum of the sessions", async () => {
		const seeded = seededInvitation(FILE);
		expect(await readTimeTalked(seeded.interviewId)).toBe(0);

		/** Talked 6 minutes, then 3: 360,000 + 180,000 = 540,000. */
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

		expect(await readTimeTalked(seeded.interviewId)).toBe(9 * MINUTE_MS);
	});

	it("refuses an interview that does not exist, rather than giving it a full clock", async () => {
		const missing = newInterviewId();

		await expect(readTimeTalked(missing)).rejects.toThrow(`There is no interview ${missing}`);
	});
});
