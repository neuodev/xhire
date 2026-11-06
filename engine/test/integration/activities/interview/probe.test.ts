import { ParticipantInfo_Kind } from "@livekit/protocol";
import { application, memoryDb } from "@test/db";
import { newInterviewId, newInterviewQuestionId, newSectionId } from "@xhire/common";
import { models } from "@xhire/db/node";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
	endExpiredInterview,
	markInterviewDormant,
	markInterviewLeft,
	readInterview,
	readInterviewRoom,
} from "@/activities/interview/probe";

/**
 * The probe's two reads, over a real database and our own client; only LiveKit's SDK is faked, its
 * answers as the real server gives them.
 */

/** LiveKit's answers, as each test sets them. */
const livekit = vi.hoisted(() => ({ listRooms: vi.fn(), listParticipants: vi.fn() }));

vi.mock("livekit-server-sdk", async (original) => ({
	...(await original<typeof import("livekit-server-sdk")>()),
	// The server API, with the two reads each test answers: a function, as the SDK's is called with new.
	RoomServiceClient: function RoomServiceClient() {
		return livekit;
	},
}));

/** When the candidate was invited, and when it runs out, in ms since the epoch. */
const INVITED_AT = 1_000;
const EXPIRES_AT = 900_000;

/** An invited interview of a new application, its one section holding these priorities' questions. */
async function invite(priorities: readonly ("must" | "if-time")[]) {
	const applicationId = await application({ linkedin: null });
	const id = newInterviewId();
	const questions = priorities.map((priority, position) => ({
		id: newInterviewQuestionId(),
		position,
		question: "Why?",
		priority,
		minutes: 3,
		followUps: [],
		listenFor: [],
		code: null,
		truth: null,
	}));
	await models.interviews.invite({
		id,
		applicationId,
		kind: "screening",
		plan: "plan.json",
		invitedAt: INVITED_AT,
		expiresAt: EXPIRES_AT,
		sections: [{ id: newSectionId(), name: "culture-fit", position: 0, questions }],
	});
	return id;
}

beforeEach(() => {
	memoryDb();
	vi.stubEnv("LIVEKIT_URL", "ws://localhost:7880");
	vi.stubEnv("LIVEKIT_API_KEY", "devkey");
	vi.stubEnv("LIVEKIT_API_SECRET", "secret");
});

describe("readInterview", () => {
	it("gives the interview, with the must questions left and the time talked from its start", async () => {
		const id = await invite(["must", "must", "if-time"]);
		await models.interviews.saveSession({
			roomSid: "RM_first",
			interviewId: id,
			openedAt: 0,
			seenAt: 360_000,
			closeReason: "participant-disconnected",
		});
		await models.interviews.saveSession({
			roomSid: "RM_second",
			interviewId: id,
			openedAt: 400_000,
			seenAt: 580_000,
			closeReason: null,
		});

		expect(await readInterview(id)).toEqual({
			id,
			applicationId: expect.any(String),
			kind: "screening",
			status: "invited",
			plan: "plan.json",
			invitedAt: INVITED_AT,
			expiresAt: EXPIRES_AT,
			openedAt: null,
			joinedAt: null,
			rejoinedAt: null,
			startedAt: null,
			leftAt: null,
			endedAt: null,
			endReason: null,
			video: null,
			mustLeft: 2,
			talkedMs: 0,
		});

		/**
		 * Started a minute into the first call: (360,000 − 60,000) + (580,000 − 400,000) = 480,000, the
		 * minute before the first question not counted.
		 */
		const sections = await models.interviews.readSections(id);
		const first = sections.at(0)?.questions.at(0);
		if (first === undefined) throw new Error("The interview has no question");
		await models.interviews.startQuestion({
			interviewId: id,
			questionId: first.id,
			startedAt: 60_000,
		});
		expect(await readInterview(id)).toMatchObject({ startedAt: 60_000, talkedMs: 480_000 });
	});

	it("gives null for an interview that is gone", async () => {
		expect(await readInterview(newInterviewId())).toBeNull();
	});
});

describe("closing an interview", () => {
	it("makes one run out dormant, and says when it changed nothing", async () => {
		const id = await invite(["must"]);

		expect(await markInterviewDormant({ id, endedAt: EXPIRES_AT - 1 })).toBe(false);
		expect(await markInterviewDormant({ id, endedAt: EXPIRES_AT })).toBe(true);
		expect(await models.interviews.get(id)).toMatchObject({ status: "dormant" });
		expect(await markInterviewDormant({ id, endedAt: EXPIRES_AT })).toBe(false);
	});

	it("ends one run out, and says when it changed nothing", async () => {
		const id = await invite(["must"]);
		const reason = "candidate-left";

		expect(await endExpiredInterview({ id, reason, endedAt: EXPIRES_AT - 1 })).toBe(false);
		expect(await endExpiredInterview({ id, reason, endedAt: EXPIRES_AT })).toBe(true);
		expect(await models.interviews.get(id)).toMatchObject({
			status: "completed",
			endReason: reason,
		});
	});

	it("marks them gone", async () => {
		const id = await invite(["must"]);

		await markInterviewLeft({ id, leftAt: INVITED_AT + 1 });

		expect(await models.interviews.get(id)).toMatchObject({ leftAt: INVITED_AT + 1 });
	});
});

describe("readInterviewRoom", () => {
	const id = newInterviewId();

	it("says empty when LiveKit holds no such room, reading no one in it", async () => {
		livekit.listRooms.mockResolvedValue([]);

		expect(await readInterviewRoom(id)).toEqual({ status: "empty" });
		expect(livekit.listRooms).toHaveBeenCalledWith([id]);
		expect(livekit.listParticipants).not.toHaveBeenCalled();
	});

	it.each([
		["the candidate", [ParticipantInfo_Kind.STANDARD], "occupied"],
		["the agent alone", [ParticipantInfo_Kind.AGENT], "occupied"],
		["both", [ParticipantInfo_Kind.STANDARD, ParticipantInfo_Kind.AGENT], "occupied"],
		["only its recording", [ParticipantInfo_Kind.EGRESS], "empty"],
		["nobody", [], "empty"],
	] as const)("with %s in the room, says %s", async (_, kinds, status) => {
		livekit.listRooms.mockResolvedValue([{ name: id }]);
		livekit.listParticipants.mockResolvedValue(kinds.map((kind) => ({ kind })));

		expect(await readInterviewRoom(id)).toEqual({ status });
	});

	it("throws when LiveKit cannot be read, for Temporal to try again", async () => {
		livekit.listRooms.mockRejectedValue(new Error("connect ECONNREFUSED"));

		await expect(readInterviewRoom(id)).rejects.toThrow("ECONNREFUSED");
	});

	it("throws when the room closes between the two reads, as a read it could not make", async () => {
		livekit.listRooms.mockResolvedValue([{ name: id }]);
		livekit.listParticipants.mockRejectedValue(new Error("not found"));

		await expect(readInterviewRoom(id)).rejects.toThrow("not found");
	});
});
