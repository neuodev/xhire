import { log, voice } from "@livekit/agents";
import { Room } from "@livekit/rtc-node";
import { migratedFile, seededInvitation, seedPlan } from "@test/db";
import { made, toolOptions } from "@test/livekit";
import { ApplicationIdSchema, INTERVIEW_TOPIC, InterviewIdSchema } from "@xhire/common";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { models } from "@/database";
import { buildClock } from "@/interview/clock";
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
function accepted(): Response {
	return new Response(JSON.stringify({ runId: "run" }));
}

/** What Temporal answers while it is down. */
function unavailable(): Response {
	return new Response("unavailable", { status: 503 });
}

/** The interview's end announced in a room whose publishing is `publishData`. */
function announce(publishData: () => Promise<void>): Promise<void> {
	const room = made(Room.prototype, { localParticipant: { publishData } });
	return announceInterviewEnd({ applicationId, interviewId, room, reason: "covered" });
}

beforeEach(() => {
	vi.stubEnv("TEMPORAL_HTTP_URL", "http://localhost:7243");
	vi.stubEnv("TEMPORAL_API_KEY", "jwt");
	vi.stubEnv("D1_FILE", FILE);
});

/** A seeded interview's end-interview tool, as the model calls it, and what it reaches. */
function buildEndTool() {
	const seeded = seededInvitation(FILE);
	const publishData = vi.fn(async () => {});
	const room = made(Room.prototype, { localParticipant: { publishData } });
	const tool = buildInterviewTools({
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		room,
		clock: buildClock({ minutes: CALL_MINUTES, talkedMs: 0, openedAt: Date.now() }),
	}).find(({ id }) => id === "end-interview");
	if (tool === undefined || !("execute" in tool)) throw new Error("the plan should end interviews");
	const addDoneCallback = vi.fn<(callback: () => void) => void>();
	const shutdown = vi.fn();
	const ctx = made(voice.RunContext.prototype, {
		speechHandle: { addDoneCallback },
		session: { shutdown },
	});
	const end = (reason: string) => tool.execute({ reason }, { ...toolOptions(), ctx });
	return { end, interviewId: seeded.interviewId, publishData, addDoneCallback, shutdown };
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
		const tool = buildInterviewTools({
			applicationId: seeded.applicationId,
			interviewId: seeded.interviewId,
			room,
			clock: buildClock({ minutes: CALL_MINUTES, talkedMs: 0, openedAt: Date.now() }),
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
});

describe("the end-interview tool", () => {
	it("writes the end to D1, tells the workflow and the call, and closes once its turn is over", async () => {
		const fetch = vi.fn(async () => accepted());
		vi.stubGlobal("fetch", fetch);
		const { end, interviewId, publishData, addDoneCallback, shutdown } = buildEndTool();

		expect(await end("covered")).toEqual({ ended: true });

		expect(await models.interviews.get(interviewId)).toMatchObject({
			status: "completed",
			endReason: "covered",
		});
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(publishData).toHaveBeenCalledTimes(1);
		expect(shutdown).not.toHaveBeenCalled();
		addDoneCallback.mock.calls.at(0)?.at(0)?.();
		expect(shutdown).toHaveBeenCalledWith({ drain: true });
	});

	it("keeps the end in D1, and still closes, when the workflow cannot be told", async () => {
		const fetch = vi.fn(async () => unavailable());
		vi.stubGlobal("fetch", fetch);
		const { end, interviewId, publishData, addDoneCallback } = buildEndTool();
		vi.useFakeTimers();

		const ended = end("candidate-left");
		await vi.advanceTimersByTimeAsync(RETRIES_MS);
		const answer = await ended;
		vi.useRealTimers();

		expect(answer).toEqual({ ended: true });
		expect(await models.interviews.get(interviewId)).toMatchObject({
			status: "completed",
			endReason: "candidate-left",
		});
		expect(publishData).toHaveBeenCalledTimes(1);
		expect(addDoneCallback).toHaveBeenCalledTimes(1);
	});

	it("refuses while questions are left, writing nothing and telling no one", async () => {
		const fetch = vi.fn(async () => accepted());
		vi.stubGlobal("fetch", fetch);
		const { end, interviewId, publishData, addDoneCallback } = buildEndTool();
		seedPlan(FILE, interviewId);

		expect(await end("covered")).toEqual({ refused: expect.stringContaining("not done") });

		expect(await models.interviews.get(interviewId)).toMatchObject({ status: "invited" });
		expect(fetch).not.toHaveBeenCalled();
		expect(publishData).not.toHaveBeenCalled();
		expect(addDoneCallback).not.toHaveBeenCalled();
	});
});

describe("announceInterviewEnd", () => {
	it("tells the call at once, while the signal is still being tried again", async () => {
		const fetch = vi.fn<() => Promise<Response>>();
		fetch.mockResolvedValueOnce(unavailable()).mockResolvedValueOnce(accepted());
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
		const fetch = vi.fn(async () => unavailable());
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
		const fetch = vi.fn(async () => accepted());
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
