import type { AgentSession, JobContext } from "@livekit/agents";
import { INTERVIEW_TOPIC, safeAsync } from "@xhire/common";
import type { InterviewSection } from "@xhire/db/node";

import { type Clock, MINUTE_MS } from "@/interview/clock";
import { listQuestions, tell } from "@/interview/tools";

/** What keeps an interview's call to its time, whichever interview it holds. */

/**
 * The minutes already spent when the call opens: none at the first join; after a dropped call,
 * the minutes the plan gives the questions done before it, as the time talked is not kept.
 *
 *   done 3 + 2, skipped 3, pending 2 → 5
 */
export function sumMinutesSpent(sections: readonly InterviewSection[]): number {
	return listQuestions(sections)
		.filter(({ status }) => status === "done")
		.reduce((sum, { minutes }) => sum + minutes, 0);
}

/**
 * Minutes past the interview's that the call may run before the agent is told to close it: the
 * clock asks it to on time; this catches a call that runs on regardless.
 */
const OVERTIME_MINUTES = 2;

/** What the agent is told when the call runs past its overtime. */
const TIME_UP =
	"Time is up. Thank the candidate, say the team will review the interview and get back to them, say goodbye, then call end-interview with out-of-time.";

/** Has the agent close the call once it runs past the interview's minutes and the overtime. */
export function scheduleOvertimeClose(ctx: JobContext, session: AgentSession, clock: Clock): void {
	const overtime = setTimeout(
		() => session.generateReply({ instructions: TIME_UP }),
		clock.readMsLeft() + OVERTIME_MINUTES * MINUTE_MS,
	);
	ctx.addShutdownCallback(async () => clearTimeout(overtime));
}

/**
 * How often the candidate's call is told the time left, in ms. Its countdown runs by itself between
 * two; each one corrects it, and shows a timer to a call that joined after the last.
 */
export const CLOCK_SYNC_MS = 5_000;

/**
 * Keeps the candidate's call on the agent's clock, from now until the call closes. A message that
 * fails is dropped: the next one says the same, more recently.
 */
export function syncClock(ctx: JobContext, clock: Clock): void {
	const send = () =>
		safeAsync(() =>
			tell(ctx.room, {
				topic: INTERVIEW_TOPIC,
				message: { kind: "clock", remaining: clock.readMsLeft() },
			}),
		);
	void send();
	const sync = setInterval(send, CLOCK_SYNC_MS);
	ctx.addShutdownCallback(async () => clearInterval(sync));
}
