import { newApplicationId, newInterviewId } from "@xhire/common";
import { describe, expect, it } from "vitest";

import { decideInterview, type Evidence, type Room } from "@/interview/decide";

/**
 * decideInterview, one test per row of its table (docs/interview/lifecycle/probe.md), and every row
 * again with the room unknown: under 6 hours it must wait, past them it must act as if empty.
 */

/** A minute, in ms. */
const MINUTE_MS = 60_000;
/** An hour, in ms. */
const HOUR_MS = 60 * MINUTE_MS;
/** A day, in ms. */
const DAY_MS = 24 * HOUR_MS;

/** When the candidate was invited, in ms since the epoch. */
const INVITED_AT = 1_000 * DAY_MS;
/** When the invitation runs out: 7 days later. */
const EXPIRES_AT = INVITED_AT + 7 * DAY_MS;
/** A moment of the invitation, a day in, with no reminder due. */
const NOW = INVITED_AT + DAY_MS;

/** An empty room. */
const EMPTY: Room = { status: "empty" };
/** A room with someone in it. */
const OCCUPIED: Room = { status: "occupied" };
/** A room just found unreadable. */
const UNKNOWN: Room = { status: "unknown", since: NOW - MINUTE_MS };
/** A room unreadable for longer than the limit, which counts as empty. */
const LONG_UNKNOWN: Room = { status: "unknown", since: NOW - 6 * HOUR_MS };

/** An invited screening interview nobody has opened yet, a day in. */
const INVITED: Evidence = {
	id: newInterviewId(),
	applicationId: newApplicationId(),
	kind: "screening",
	status: "invited",
	plan: "interviews/0b6f/7c1e/plan.json",
	invitedAt: INVITED_AT,
	expiresAt: EXPIRES_AT,
	openedAt: null,
	joinedAt: null,
	rejoinedAt: null,
	startedAt: null,
	leftAt: null,
	endedAt: null,
	endReason: null,
	mustLeft: 3,
	talkedMs: 0,
	room: EMPTY,
	reminders: 0,
	followUps: 0,
};

/** The same, started two hours ago, and already found gone. */
const STARTED: Evidence = {
	...INVITED,
	joinedAt: NOW - 2 * HOUR_MS,
	startedAt: NOW - 2 * HOUR_MS,
	leftAt: NOW - 30 * MINUTE_MS,
	talkedMs: 5 * MINUTE_MS,
};

describe("decideInterview", () => {
	describe("row 1: over in D1", () => {
		it.each([EMPTY, OCCUPIED, UNKNOWN])(
			"gives the row's reason whatever the room says: %o",
			(room) => {
				const decision = decideInterview(
					{ ...STARTED, status: "completed", endReason: "out-of-time", room },
					NOW,
				);

				expect(decision).toEqual({ action: "already-ended", reason: "out-of-time" });
			},
		);

		it("finishes going dormant, whatever the room says", () => {
			const decision = decideInterview({ ...INVITED, status: "dormant", room: OCCUPIED }, NOW);

			expect(decision).toEqual({ action: "mark-dormant" });
		});
	});

	describe("row 2: a call going on", () => {
		it("does nothing to an occupied room, looking again in 5 minutes", () => {
			const decision = decideInterview(
				{
					...STARTED,
					joinedAt: NOW - 10 * MINUTE_MS,
					mustLeft: 0,
					expiresAt: NOW - 1,
					room: OCCUPIED,
				},
				NOW,
			);

			expect(decision).toEqual({ action: "wait", lookAt: NOW + 5 * MINUTE_MS });
		});

		it("takes a connect moments ago for a call, though the room is empty yet", () => {
			const joined = { ...STARTED, leftAt: null, rejoinedAt: NOW - MINUTE_MS };

			expect(decideInterview(joined, NOW)).toEqual({
				action: "wait",
				lookAt: NOW + 5 * MINUTE_MS,
			});
		});

		it("stops taking it for a call 2 minutes after the connect", () => {
			const joined = { ...STARTED, leftAt: null, rejoinedAt: NOW - 2 * MINUTE_MS };

			expect(decideInterview(joined, NOW).action).toBe("mark-left");
		});

		it.each([
			["screening by time talked", "screening", 22 * MINUTE_MS, NOW - MINUTE_MS],
			["technical by time talked", "technical", 67 * MINUTE_MS, NOW - MINUTE_MS],
			["a dead agent, by the connect", "screening", 0, NOW - 22 * MINUTE_MS],
		] as const)("flags a stuck call: %s", (_, kind, talkedMs, joinedAt) => {
			const decision = decideInterview(
				{ ...STARTED, kind, talkedMs, joinedAt, room: OCCUPIED },
				NOW,
			);

			expect(decision).toEqual({ action: "flag-stuck-call", lookAt: NOW + 5 * MINUTE_MS });
		});

		it.each([
			["screening", "screening", 21 * MINUTE_MS],
			["technical", "technical", 66 * MINUTE_MS],
		] as const)("flags no call under its limit: %s", (_, kind, talkedMs) => {
			const decision = decideInterview(
				{ ...STARTED, kind, talkedMs, joinedAt: NOW - MINUTE_MS, room: OCCUPIED },
				NOW,
			);

			expect(decision.action).toBe("wait");
		});

		it("flags no room never connected to", () => {
			const decision = decideInterview({ ...INVITED, room: OCCUPIED, talkedMs: MINUTE_MS }, NOW);

			expect(decision.action).toBe("wait");
		});

		it("flags no empty room, however long they talked before connecting again", () => {
			const joined = { ...STARTED, talkedMs: 23 * MINUTE_MS, rejoinedAt: NOW - MINUTE_MS };

			expect(decideInterview(joined, NOW).action).toBe("wait");
		});
	});

	describe("row 3: a room unknown", () => {
		it("does nothing under 6 hours, looking again in 5 minutes", () => {
			expect(decideInterview({ ...INVITED, room: UNKNOWN }, NOW)).toEqual({
				action: "wait",
				lookAt: NOW + 5 * MINUTE_MS,
			});
		});
	});

	describe("row 4: must questions finished", () => {
		it("ends it covered, the agent never having said so", () => {
			expect(decideInterview({ ...STARTED, mustLeft: 0 }, NOW)).toEqual({
				action: "end-interview",
				reason: "covered",
			});
		});

		it("does not end one never started, though it has no must question left", () => {
			expect(decideInterview({ ...INVITED, mustLeft: 0 }, NOW).action).toBe("wait");
		});
	});

	describe("row 5: time used up", () => {
		it.each([
			["screening", 15],
			["technical", 60],
		] as const)("ends %s out-of-time at its minutes", (kind, minutes) => {
			const decision = decideInterview({ ...STARTED, kind, talkedMs: minutes * MINUTE_MS }, NOW);

			expect(decision).toEqual({ action: "end-interview", reason: "out-of-time" });
		});

		it("does not end it a moment before", () => {
			const decision = decideInterview({ ...STARTED, talkedMs: 15 * MINUTE_MS - 1 }, NOW);

			expect(decision.action).toBe("wait");
		});
	});

	describe("row 6: started, past expiresAt", () => {
		it("ends it candidate-left", () => {
			expect(decideInterview({ ...STARTED, expiresAt: NOW }, NOW)).toEqual({
				action: "end-interview",
				reason: "candidate-left",
			});
		});
	});

	describe("row 7: never started, past expiresAt", () => {
		it("makes it dormant", () => {
			expect(decideInterview({ ...INVITED, expiresAt: NOW }, NOW)).toEqual({
				action: "mark-dormant",
			});
		});
	});

	describe("row 8: found gone", () => {
		it("writes it, the first follow-up due in an hour", () => {
			expect(decideInterview({ ...STARTED, leftAt: null }, NOW)).toEqual({
				action: "mark-left",
				lookAt: NOW + HOUR_MS,
			});
		});

		it("starts the follow-ups over, whatever was sent before they rejoined", () => {
			expect(decideInterview({ ...STARTED, leftAt: null, followUps: 2 }, NOW)).toEqual({
				action: "mark-left",
				lookAt: NOW + HOUR_MS,
			});
		});
	});

	describe("row 9: follow-ups", () => {
		it("sends the first an hour after they left", () => {
			const leftAt = NOW - HOUR_MS;

			expect(decideInterview({ ...STARTED, leftAt }, NOW)).toEqual({
				action: "send-follow-up",
				sent: 1,
				lookAt: leftAt + 2 * DAY_MS,
			});
		});

		it("sends one for two due, keeping the count the clock gives", () => {
			const decision = decideInterview({ ...STARTED, leftAt: NOW - 3 * DAY_MS }, NOW);

			expect(decision).toEqual({ action: "send-follow-up", sent: 2, lookAt: EXPIRES_AT });
		});

		it("sends none already sent", () => {
			const leftAt = NOW - HOUR_MS;

			expect(decideInterview({ ...STARTED, leftAt, followUps: 1 }, NOW)).toEqual({
				action: "wait",
				lookAt: leftAt + 2 * DAY_MS,
			});
		});

		it("sends no invitation reminder once started", () => {
			const late = INVITED_AT + 5 * DAY_MS;

			expect(decideInterview({ ...STARTED, leftAt: late - MINUTE_MS }, late).action).toBe("wait");
		});
	});

	describe("row 10: reminders", () => {
		it.each([
			["day 2", 2, 0, 1, 4],
			["day 4", 4, 1, 2, 6],
			["day 6", 6, 2, 3, null],
			["asleep to day 5, one sent", 5, 1, 2, 6],
		] as const)("sends one on %s", (_, day, reminders, sent, nextDay) => {
			const now = INVITED_AT + day * DAY_MS;

			expect(decideInterview({ ...INVITED, reminders }, now)).toEqual({
				action: "send-reminder",
				sent,
				lookAt: nextDay === null ? EXPIRES_AT : INVITED_AT + nextDay * DAY_MS,
			});
		});

		it("goes on for one who connected without reaching a question", () => {
			const now = INVITED_AT + 4 * DAY_MS;
			const joinedAt = INVITED_AT + 3 * DAY_MS;

			expect(decideInterview({ ...INVITED, joinedAt, reminders: 1 }, now)).toMatchObject({
				action: "send-reminder",
				sent: 2,
			});
		});
	});

	describe("row 11: otherwise", () => {
		it("waits for the next reminder", () => {
			expect(decideInterview(INVITED, NOW)).toEqual({
				action: "wait",
				lookAt: INVITED_AT + 2 * DAY_MS,
			});
		});

		it("waits for the invitation to run out once every reminder went", () => {
			const now = INVITED_AT + 6 * DAY_MS;

			expect(decideInterview({ ...INVITED, reminders: 3 }, now)).toEqual({
				action: "wait",
				lookAt: EXPIRES_AT,
			});
		});

		it.each([
			["screening", 20],
			["technical", 65],
		] as const)(
			"looks at %s %i minutes after a connect, even if every hint is lost",
			(kind, minutes) => {
				const joinedAt = NOW - 5 * MINUTE_MS;

				expect(decideInterview({ ...INVITED, kind, joinedAt }, NOW)).toEqual({
					action: "wait",
					lookAt: joinedAt + minutes * MINUTE_MS,
				});
			},
		);

		it("looks from the latest connect, not the first", () => {
			const rejoinedAt = NOW - 5 * MINUTE_MS;

			expect(
				decideInterview({ ...INVITED, joinedAt: NOW - HOUR_MS, rejoinedAt }, NOW),
			).toMatchObject({ lookAt: rejoinedAt + 20 * MINUTE_MS });
		});
	});

	describe("every row with the room unknown under 6 hours", () => {
		it.each([
			["row 4", { ...STARTED, mustLeft: 0 }],
			["row 5", { ...STARTED, talkedMs: 15 * MINUTE_MS }],
			["row 6", { ...STARTED, expiresAt: NOW }],
			["row 7", { ...INVITED, expiresAt: NOW }],
			["row 8", { ...STARTED, leftAt: null }],
			["row 9", { ...STARTED, leftAt: NOW - HOUR_MS }],
			["row 10", { ...INVITED, invitedAt: NOW - 2 * DAY_MS }],
			["row 11", INVITED],
		] as const)("%s waits, changing nothing", (_, evidence) => {
			expect(decideInterview({ ...evidence, room: UNKNOWN }, NOW)).toEqual({
				action: "wait",
				lookAt: NOW + 5 * MINUTE_MS,
			});
		});
	});

	describe("every row with the room unknown for 6 hours", () => {
		it.each([
			["row 4", { ...STARTED, mustLeft: 0 }, { action: "end-interview", reason: "covered" }],
			[
				"row 5",
				{ ...STARTED, talkedMs: 15 * MINUTE_MS },
				{ action: "end-interview", reason: "out-of-time" },
			],
			[
				"row 6",
				{ ...STARTED, expiresAt: NOW },
				{ action: "end-interview", reason: "candidate-left" },
			],
			["row 7", { ...INVITED, expiresAt: NOW }, { action: "mark-dormant" }],
			["row 8", { ...STARTED, leftAt: null }, { action: "mark-left" }],
			["row 9", { ...STARTED, leftAt: NOW - HOUR_MS }, { action: "send-follow-up" }],
			["row 10", { ...INVITED, invitedAt: NOW - 2 * DAY_MS }, { action: "send-reminder" }],
			["row 11", INVITED, { action: "wait" }],
		] as const)("%s acts as if the room were empty", (_, evidence, expected) => {
			expect(decideInterview({ ...evidence, room: LONG_UNKNOWN }, NOW)).toMatchObject(expected);
		});
	});

	it("never looks again at a moment already past", () => {
		const moments = [1, 2, 3, 4, 5, 6].map((day) => INVITED_AT + day * DAY_MS);

		for (const now of moments) {
			const decision = decideInterview({ ...INVITED, joinedAt: INVITED_AT }, now);
			if ("lookAt" in decision) expect(decision.lookAt).toBeGreaterThan(now);
		}
	});
});
