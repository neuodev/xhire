import { type AgentSession, type JobContext, log } from "@livekit/agents";
import {
	type ApplicationId,
	buildTimers,
	CLOSING_MINUTES,
	type Deployment,
	INTERVIEW_TOPIC,
	type InterviewId,
	safe,
} from "@xhire/common";

import { models } from "@/database";
import { buildStopwatch, type Clock, MINUTE_MS, type Stopwatch } from "@/interview/clock";
import { announceInterviewEnd, safeTell } from "@/interview/tools";

/** What keeps an interview's call to its time, whichever interview it holds. */

/**
 * The interview's stopwatch as the call opens: the time its earlier calls talked from its first
 * question on (D1's talkedMs), running from now for an interview already started, so a call joined
 * again goes on from where the last one stopped; still until the first question otherwise.
 *
 *   started, talked 6 minutes, then 3 → 540,000 used, running from now
 *   not started yet                   → 0 used, still until start-question
 */
export async function loadStopwatch(interviewId: InterviewId): Promise<Stopwatch> {
	const interview = await models.interviews.readWithProgress(interviewId);
	if (interview === null) throw new Error(`There is no interview ${interviewId}`);
	const startedAt = interview.startedAt === null ? null : Date.now();
	return buildStopwatch({ talkedMs: interview.talkedMs, startedAt });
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
	/** The call's deployment, whose workflow hears the interview end. */
	deployment: Deployment;
};

/**
 * Ends the call without asking the model, which has had its minutes to say goodbye. A failure to write
 * the end is logged and the call still closes, as the engine's next look ends it from the time talked,
 * and every further minute costs models. An end already written stays as it is.
 */
async function endCallOutOfTime({
	ctx,
	session,
	applicationId,
	interviewId,
	deployment,
}: CallScope) {
	const ended = await safe(
		models.interviews.end({ id: interviewId, reason: "out-of-time", endedAt: Date.now() }),
	);
	if (ended.errored()) log().error({ err: ended.error(), interviewId }, "could not end the call");
	await announceInterviewEnd({
		applicationId,
		interviewId,
		deployment,
		room: ctx.room,
		reason: "out-of-time",
	});
	/** Not drained: a model that is stuck would hold the call open, which is what this is here to end. */
	session.shutdown({ drain: false });
}

/**
 * Keeps the call to its time, whatever the model does, from the moment the clock starts (the first
 * question): asks the model to close at the limit, and ends the call itself once CLOSING_MINUTES more
 * have passed. So a charge pays for at most that long after the first question.
 *
 *   screening, started, 6 minutes left → the model is asked in 6, and the call ends in 6 + 2 = 8
 *   screening, started, none left      → the model is asked now, and the call ends in 2
 *   screening, first question 1 minute after the call opens → asked at 1 + 15, ended at 1 + 17
 *
 * A call that never reaches its first question still closes, after as long as the interview would
 * have had: its minutes and the closing ones from now. The interview is not ended, as it never
 * started: the candidate may join again until it expires.
 *
 *   screening, never started → the call closes in 15 + 2 = 17 minutes
 */
export function scheduleCallClose(scope: CallScope & { clock: Clock }): void {
	/** The call's timers, cleared as it closes, after which none is scheduled, however late the clock starts. */
	const timers = buildTimers();
	scope.ctx.addShutdownCallback(async () => timers.clear());
	const closingMs = CLOSING_MINUTES * MINUTE_MS;

	/** Before the first question: the call's cap, cancelled once the clock starts. */
	const cancelOpening = timers.after(scope.clock.readMsLeft() + closingMs, () =>
		scope.session.shutdown({ drain: false }),
	);

	/** From the first question: the limit, then the closing minutes. */
	void scope.clock.stopwatch.started.then(() => {
		cancelOpening();
		const left = scope.clock.readMsLeft();
		timers.after(left, () => askModelToClose(scope.session));
		timers.after(left + closingMs, () => endCallOutOfTime(scope));
	});
}

/**
 * How often the candidate's call is told the time left, in ms. Its countdown runs by itself between
 * two; each one corrects it, and shows a timer to a call that joined after the last.
 */
export const CLOCK_SYNC_MS = 5_000;

/**
 * Keeps the candidate's call on the agent's clock, from the first question until the call closes. The
 * call shows no timer before then, as its countdown runs by itself between two messages and the clock
 * is still; it gets one the moment the clock starts, and every CLOCK_SYNC_MS after. A message that
 * fails is dropped: the next one says the same, more recently.
 *
 *   started in an earlier call → told now, and every 5 s
 *   first question at 0:40     → nothing until 0:40, told then, then every 5 s
 */
export function syncClock(ctx: JobContext, clock: Clock): void {
	const send = async () => {
		if (!clock.stopwatch.isRunning()) return;
		await safeTell(ctx.room, {
			topic: INTERVIEW_TOPIC,
			message: { kind: "clock", remaining: clock.readMsLeft() },
		});
	};
	void clock.stopwatch.started.then(send);
	const sync = setInterval(send, CLOCK_SYNC_MS);
	ctx.addShutdownCallback(async () => clearInterval(sync));
}
