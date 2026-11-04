import { type AgentSession, type JobContext, log } from "@livekit/agents";
import {
	type ApplicationId,
	CLOSING_MINUTES,
	INTERVIEW_TOPIC,
	type InterviewId,
	safe,
} from "@xhire/common";

import { models } from "@/database";
import { type Clock, MINUTE_MS } from "@/interview/clock";
import { announceInterviewEnd, safeTell } from "@/interview/tools";

/** What keeps an interview's call to its time, whichever interview it holds. */

/**
 * The time already talked when the call opens, in ms, across the interview's sessions: none at the
 * first join, so a call joined again goes on from where the last one stopped, whatever it finished.
 *
 *   talked 6 minutes, then 3 → 540,000
 */
export async function readTimeTalked(interviewId: InterviewId): Promise<number> {
	const interview = await models.interviews.readWithProgress(interviewId);
	if (interview === null) throw new Error(`There is no interview ${interviewId}`);
	return interview.talkedMs;
}

/** What the model is told at the limit, whichever tools its interview gives it. */
const TIME_UP =
	"Time is up. Thank the candidate, say the team will review the interview and get back to them, and say goodbye. If you have end-interview, call it with out-of-time.";

/**
 * Asks the model to close the call, and waits for its reply to play. A failure is logged, as the call's
 * end does not depend on it.
 */
async function askModelToClose(session: AgentSession): Promise<void> {
	const asked = await safe(() => session.generateReply({ instructions: TIME_UP }));
	if (asked.errored()) log().warn({ err: asked.error() }, "could not ask the model to close");
}

/** The interview a call holds, and how to reach everyone who hears that it ended. */
type CallScope = {
	/** The job the call runs in. */
	ctx: JobContext;
	/** The call's session. */
	session: AgentSession;
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** The interview. */
	interviewId: InterviewId;
};

/**
 * Ends the call without asking the model, which has had its minutes to say goodbye. A failure to write
 * the end is logged and the call still closes, as the engine's next look ends it from the time talked,
 * and every further minute costs models. An end already written stays as it is.
 */
async function endCallOutOfTime({ ctx, session, applicationId, interviewId }: CallScope) {
	const ended = await safe(
		models.interviews.end({ id: interviewId, reason: "out-of-time", endedAt: Date.now() }),
	);
	if (ended.errored()) log().error({ err: ended.error(), interviewId }, "could not end the call");
	await announceInterviewEnd({ applicationId, interviewId, room: ctx.room, reason: "out-of-time" });
	/** Not drained: a model that is stuck would hold the call open, which is what this is here to end. */
	session.shutdown({ drain: false });
}

/**
 * Keeps the call to its time, whatever the model does: asks the model to close at the limit, and ends
 * the call itself once CLOSING_MINUTES more have passed. So a charge pays for at most that long.
 *
 *   screening, 6 minutes left → the model is asked in 6, and the call ends in 6 + 2 = 8
 *   screening, none left      → the model is asked now, and the call ends in 2
 */
export function scheduleCallClose(scope: CallScope & { clock: Clock }): void {
	const left = scope.clock.readMsLeft();
	const asking = setTimeout(() => askModelToClose(scope.session), left);
	const ending = setTimeout(() => endCallOutOfTime(scope), left + CLOSING_MINUTES * MINUTE_MS);
	scope.ctx.addShutdownCallback(async () => {
		clearTimeout(asking);
		clearTimeout(ending);
	});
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
		safeTell(ctx.room, {
			topic: INTERVIEW_TOPIC,
			message: { kind: "clock", remaining: clock.readMsLeft() },
		});
	void send();
	const sync = setInterval(send, CLOCK_SYNC_MS);
	ctx.addShutdownCallback(async () => clearInterval(sync));
}
