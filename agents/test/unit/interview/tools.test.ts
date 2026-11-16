import { log, voice } from "@livekit/agents";
import { Room } from "@livekit/rtc-node";
import { migratedFile, seededInvitation, seedPlan } from "@test/db";
import { made, toolOptions } from "@test/livekit";
import { ApplicationIdSchema, INTERVIEW_TOPIC, InterviewIdSchema } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { models } from "@/database";
import { buildClock, buildStopwatch } from "@/interview/clock";
import { announceInterviewEnd, buildInterviewTools } from "@/interview/tools";

/** The database these tests share, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** How long the seeded call is, in minutes: any above what its plan needs. */
const CALL_MINUTES = 15;

const applicationId = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
const interviewId = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** The longest the signal is retried for, in ms: 1 + 2 + 4 + 8 s (session.ts, HINT_RETRY). */
const RETRIES_MS = 15_000;

/** What Temporal answers a signal it accepted. */
function answerAccepted(): Response {
	return new Response(JSON.stringify({ runId: "run" }));
}

/** What Temporal answers while it is down. */
function answerUnavailable(): Response {
	return new Response("unavailable", { status: 503 });
}

/** The interview's end announced in a room whose publishing is `publishData`. */
function announce(publishData: () => Promise<void>): Promise<void> {
	const room = made(Room.prototype, { localParticipant: { publishData } });
	return announceInterviewEnd({
		applicationId,
		interviewId,
		deployment: "main",
		room,
		reason: "covered",
	});
}

beforeEach(() => {
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	vi.stubEnv("D1_FILE", FILE);
});

/** A clock of CALL_MINUTES with `talkedMs` used, running from now. */
function buildCallClock(talkedMs = 0) {
	const stopwatch = buildStopwatch({ talkedMs, startedAt: Date.now() });
	return buildClock({ minutes: CALL_MINUTES, stopwatch });
}

/**
 * A seeded interview's end-interview tool, a preview call's, as the model calls it, and what it
 * reaches.
 */
function buildEndTool(clock = buildCallClock()) {
	const seeded = seededInvitation(FILE);
	const publishData = vi.fn(async () => {});
	const room = made(Room.prototype, { localParticipant: { publishData } });
	const tool = buildInterviewTools({
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		deployment: "preview",
		room,
		clock,
	}).find(({ id }) => id === "end-interview");
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should end interviews");
	const addDoneCallback = vi.fn<(callback: () => void) => void>();
	const shutdown = vi.fn();
	const ctx = made(voice.RunContext.prototype, {
		speechHandle: { addDoneCallback },
		session: { shutdown },
	});
	const end = (reason: string) => tool.execute({ reason }, { ...toolOptions(), ctx });
	return {
		end,
		parameters: tool.parameters,
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		publishData,
		addDoneCallback,
		shutdown,
	};
}

describe("the start-question tool", () => {
	it("keeps the mark, and logs why, when the call cannot be told its progress", async () => {
		const warn = vi.spyOn(log(), "warn");
		const seeded = seededInvitation(FILE);
		seedPlan(FILE, seeded.interviewId);
		const publishData = vi.fn(async () => {
			throw new Error("the room is gone");
		});
		const room = made(Room.prototype, { localParticipant: { publishData } });
		const clock = buildClock({
			minutes: CALL_MINUTES,
			stopwatch: buildStopwatch({ talkedMs: 0, startedAt: null }),
		});
		const tool = buildInterviewTools({
			applicationId: seeded.applicationId,
			interviewId: seeded.interviewId,
			deployment: "main",
			room,
			clock,
		}).find(({ id }) => id === "start-question");
		if (tool === undefined || !("execute" in tool))
			throw new Error("the plan should ask questions");
		const sections = await models.interviews.readSections(seeded.interviewId);
		const questionId = sections.at(0)?.questions.at(0)?.id;

		const answer = await tool.execute({ questionId }, toolOptions());

		expect(answer).toEqual({ status: "in-progress" });
		expect(warn).toHaveBeenCalledWith(
			{ err: expect.any(Error), topic: INTERVIEW_TOPIC },
			"could not tell the call",
		);
		expect(await models.interviews.get(seeded.interviewId)).toMatchObject({
			startedAt: expect.any(Number),
		});
	});

	it("starts the clock with the interview, at the moment D1 keeps", async () => {
		const seeded = seededInvitation(FILE);
		seedPlan(FILE, seeded.interviewId);
		const room = made(Room.prototype, { localParticipant: { publishData: vi.fn(async () => {}) } });
		const clock = buildClock({
			minutes: CALL_MINUTES,
			stopwatch: buildStopwatch({ talkedMs: 0, startedAt: null }),
		});
		const tool = buildInterviewTools({
			applicationId: seeded.applicationId,
			interviewId: seeded.interviewId,
			deployment: "main",
			room,
			clock,
		}).find(({ id }) => id === "start-question");
		if (tool === undefined || !("execute" in tool))
			throw new Error("the plan should ask questions");
		const sections = await models.interviews.readSections(seeded.interviewId);
		const questionId = sections.at(0)?.questions.at(0)?.id;
		const startedAt = Date.UTC(2026, 9, 31, 12);
		vi.useFakeTimers({ now: startedAt, toFake: ["Date"] });

		await tool.execute({ questionId }, toolOptions());

		expect(await models.interviews.get(seeded.interviewId)).toMatchObject({ startedAt });
		expect(clock.stopwatch.isRunning()).toBe(true);
		vi.setSystemTime(startedAt + 60_000);
		expect(clock.stopwatch.readMsUsed()).toBe(60_000);
		vi.useRealTimers();
	});
});

describe("the end-interview tool", () => {
	it("never lets the model take the candidate for gone, which only the engine decides", () => {
		const { parameters } = buildEndTool();
		if (!(parameters instanceof z.ZodType)) throw new Error("the tool's input should be zod's");

		expect(parameters.safeParse({ reason: "candidate-left" }).success).toBe(false);
		expect(parameters.safeParse({ reason: "candidate-asked" }).success).toBe(true);
	});

	it("writes the end to D1, tells the workflow and the call, and closes once its turn is over", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => answerAccepted()),
		);
		const tool = buildEndTool();

		expect(await tool.end("covered")).toEqual({ ended: true });

		expect(await models.interviews.get(tool.interviewId)).toMatchObject({
			status: "completed",
			endReason: "covered",
		});
		expect(fetch).toHaveBeenCalledTimes(1);
		/** The call's deployment's workflow, preview:application-…, its colon escaped in the URL. */
		expect(String(vi.mocked(fetch).mock.calls.at(0)?.at(0))).toContain(
			`/workflows/preview%3Aapplication-${tool.applicationId}/`,
		);
		expect(tool.publishData).toHaveBeenCalledTimes(1);
		expect(tool.shutdown).not.toHaveBeenCalled();
		tool.addDoneCallback.mock.calls.at(0)?.at(0)?.();
		expect(tool.shutdown).toHaveBeenCalledWith({ drain: true });
	});

	it("keeps the end in D1, and still closes, when the workflow cannot be told", async () => {
		const fetch = vi.fn(async () => answerUnavailable());
		vi.stubGlobal("fetch", fetch);
		const { end, interviewId, publishData, addDoneCallback } = buildEndTool();
		vi.useFakeTimers();

		const ended = end("candidate-asked");
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		const answer = await ended;
		vi.useRealTimers();

		expect(answer).toEqual({ ended: true });
		expect(await models.interviews.get(interviewId)).toMatchObject({
			status: "completed",
			endReason: "candidate-asked",
		});
		expect(publishData).toHaveBeenCalledTimes(1);
		expect(addDoneCallback).toHaveBeenCalledTimes(1);
	});

	it("refuses while questions are left, writing nothing and telling no one", async () => {
		const fetch = vi.fn(async () => answerAccepted());
		vi.stubGlobal("fetch", fetch);
		const { end, interviewId, publishData, addDoneCallback } = buildEndTool();
		seedPlan(FILE, interviewId);

		expect(await end("covered")).toEqual({ refused: expect.stringContaining("not done") });

		expect(await models.interviews.get(interviewId)).toMatchObject({ status: "invited" });
		expect(fetch).not.toHaveBeenCalled();
		expect(publishData).not.toHaveBeenCalled();
		expect(addDoneCallback).not.toHaveBeenCalled();
	});

	it("refuses out-of-time while the clock has time left, whatever must questions are left", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => answerAccepted()),
		);
		/** 9 of 15 minutes used: 6 left, though the seeded plan's must question still waits. */
		const { end, interviewId } = buildEndTool(buildCallClock(9 * 60_000));
		seedPlan(FILE, interviewId);

		expect(await end("out-of-time")).toEqual({
			refused: expect.stringContaining("6 minutes are left"),
		});
		expect(await models.interviews.get(interviewId)).toMatchObject({ status: "invited" });
	});

	it("ends out-of-time once the clock has run out, with questions left", async () => {
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => answerAccepted()),
		);
		const { end, interviewId } = buildEndTool(buildCallClock(CALL_MINUTES * 60_000));
		seedPlan(FILE, interviewId);

		expect(await end("out-of-time")).toEqual({ ended: true });
		expect(await models.interviews.get(interviewId)).toMatchObject({ endReason: "out-of-time" });
	});
});

describe("announceInterviewEnd", () => {
	it("tells the call at once, while the signal is still being tried again", async () => {
		const fetch = vi.fn<() => Promise<Response>>();
		fetch.mockResolvedValueOnce(answerUnavailable()).mockResolvedValueOnce(answerAccepted());
		vi.stubGlobal("fetch", fetch);
		const publishData = vi.fn(async () => {});
		vi.useFakeTimers();

		const announced = announce(publishData);
		await vi.advanceTimersByTimeAsync(0);
		expect(publishData).toHaveBeenCalledTimes(1);
		expect(fetch).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await announced;
		vi.useRealTimers();
		expect(fetch).toHaveBeenCalledTimes(2);
	});

	it("still tells the call, and logs why, when the signal never gets through", async () => {
		const error = vi.spyOn(log(), "error");
		const fetch = vi.fn(async () => answerUnavailable());
		vi.stubGlobal("fetch", fetch);
		const publishData = vi.fn(async () => {});
		vi.useFakeTimers();

		const announced = announce(publishData);
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		await announced;
		vi.useRealTimers();

		expect(fetch).toHaveBeenCalledTimes(5);
		expect(publishData).toHaveBeenCalledTimes(1);
		expect(error).toHaveBeenCalledWith(
			{ err: expect.any(Error), interviewId },
			"could not tell the workflow to look",
		);
	});

	it("still sends the signal, and logs why, when the call cannot be told", async () => {
		const warn = vi.spyOn(log(), "warn");
		const fetch = vi.fn(async () => answerAccepted());
		vi.stubGlobal("fetch", fetch);

		await announce(async () => {
			throw new Error("the room is closed");
		});

		expect(fetch).toHaveBeenCalledTimes(1);
		expect(warn).toHaveBeenCalledWith(
			{ err: new Error("the room is closed"), topic: INTERVIEW_TOPIC },
			"could not tell the call",
		);
	});
});
