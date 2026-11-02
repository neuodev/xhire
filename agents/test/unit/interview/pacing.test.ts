import { AgentSession } from "@livekit/agents";
import { job, made } from "@test/livekit";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { buildClock, MINUTE_MS } from "@/interview/clock";
import { scheduleOvertimeClose } from "@/interview/pacing";

/** When the call opened, in ms since the epoch: 2026-10-31 12:00 UTC. */
const OPENED = Date.UTC(2026, 9, 31, 12);

beforeEach(() => {
	vi.useFakeTimers({ now: OPENED });
});

afterEach(() => {
	vi.useRealTimers();
});

it("has the agent close the call two minutes past the interview's minutes, not before", () => {
	const { ctx } = job({ name: "room", people: [] });
	const generateReply = vi.fn();
	const session = made(AgentSession.prototype, { generateReply });

	scheduleOvertimeClose(ctx, session, buildClock({ minutes: 15, spent: 0, openedAt: OPENED }));

	/** 15 + 2 = 17 minutes in. */
	vi.advanceTimersByTime(17 * MINUTE_MS - 1);
	expect(generateReply).not.toHaveBeenCalled();
	vi.advanceTimersByTime(1);
	expect(generateReply).toHaveBeenCalledWith({
		instructions: expect.stringContaining("end-interview with out-of-time"),
	});
});
