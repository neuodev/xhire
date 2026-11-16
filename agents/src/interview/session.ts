/**
 * One instance of the interview's room, kept in D1 for as long as its call lasts: what the time talked
 * is counted from (seenAt − openedAt), what puts the call's transcripts in order, and why it ended. A
 * write that fails is logged and the call goes on, as the interview matters more than its record, and
 * the next write makes it up: only the last heartbeat's time can be lost. As the session closes, the
 * application's workflow is told to look at the interview. A playground test call holds no interview,
 * and keeps its own record (playground/session.ts).
 */
import { log, voice } from "@livekit/agents";
import {
	type AgentMetadata,
	type ApplicationId,
	type Deployment,
	type InterviewId,
	type RetryPolicy,
	safe,
} from "@xhire/common";
import type { SessionCloseReason } from "@xhire/db/schemas";

import { models } from "@/database";
import { workflows } from "@/workflows";

/** How often a call says it is still going, in ms: a crash loses at most this much of its time. */
const HEARTBEAT_MS = 30_000;

/**
 * How telling the workflow to look is tried again, Temporal being a moment away. Safe to repeat, as a
 * second look changes nothing. 5 attempts wait at most 1 + 2 + 4 + 8 = 15 s.
 */
const HINT_RETRY: RetryPolicy = {
	maximumAttempts: 5,
	initialInterval: "1s",
	backoffCoefficient: 2,
	maximumInterval: "8s",
};

/** Each of LiveKit's reasons in our spelling; one it adds fails the typecheck until it is here. */
const CLOSE_REASONS: Record<voice.CloseReason, SessionCloseReason> = {
	[voice.CloseReason.ERROR]: "error",
	[voice.CloseReason.JOB_SHUTDOWN]: "job-shutdown",
	[voice.CloseReason.PARTICIPANT_DISCONNECTED]: "participant-disconnected",
	[voice.CloseReason.USER_INITIATED]: "user-initiated",
};

/**
 * Why the session closed, in our spelling. LiveKit types a shutdown's reason as any string, as a job
 * may pass its own, which we keep as an error, rather than leaving it null, which means the process died:
 *
 *   participant_disconnected → participant-disconnected
 *   something of the job's   → error
 */
function readCloseReason(reason: string): SessionCloseReason {
	const known = Object.entries(CLOSE_REASONS).find(([livekit]) => livekit === reason);
	if (known === undefined) return "error";
	const [, ours] = known;
	return ours;
}

/**
 * Tells the application's workflow to look at the interview now. It carries no facts, as D1 and LiveKit
 * say what happened, so one that never gets through only delays the look, and is just logged.
 */
export async function hintInterviewChanged({
	applicationId,
	interviewId,
	deployment,
}: {
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** The interview to look at. */
	interviewId: InterviewId;
	/** The call's deployment, whose workflow is told. */
	deployment: Deployment;
}): Promise<void> {
	const signal = () =>
		workflows(deployment).application.signal(applicationId, "interview-changed", { interviewId });
	const signalled = await safe(signal, HINT_RETRY);
	if (signalled.errored())
		log().error({ err: signalled.error(), interviewId }, "could not tell the workflow to look");
}

/**
 * Keeps the call's session in D1: at its start, at every heartbeat, and as it closes, when it also tells
 * the workflow to look. `onClose` gives what the job must wait for before it ends, so neither is cut off.
 *
 *   opened at 10:00, closed at 10:06 as the candidate left
 *   → { openedAt: 10:00, seenAt: 10:06, closeReason: "participant-disconnected" }, and a look
 */
export function trackSession({
	session,
	applicationId,
	interviewId,
	deployment,
	roomSid,
	onClose,
}: {
	/** The call's session. */
	session: voice.AgentSession;
	/** The application the interview belongs to. */
	applicationId: ApplicationId;
	/** The interview it is a call of. */
	interviewId: InterviewId;
	/** The call's deployment, whose workflow is told as it closes. */
	deployment: Deployment;
	/** This instance of the interview's room. */
	roomSid: string;
	/** Told what to wait for once the session closes. */
	onClose: (closing: Promise<void>) => void;
}): void {
	const openedAt = Date.now();

	/** One write of the session, which never fails the call. */
	const writeSession = async (closeReason: SessionCloseReason | null) => {
		const saved = await safe(
			models.interviews.saveSession({
				roomSid,
				interviewId,
				openedAt,
				seenAt: Date.now(),
				closeReason,
			}),
		);
		if (saved.errored()) log().warn({ error: saved.error() }, "could not keep the call's session");
	};

	/** The last write, then the look, which should find it: neither failing stops the other. */
	const closeSession = async (reason: string) => {
		await safe(writeSession(readCloseReason(reason)));
		await safe(hintInterviewChanged({ applicationId, interviewId, deployment }));
	};

	/** The heartbeat, from the first write to the close. */
	const heartbeat = setInterval(() => writeSession(null), HEARTBEAT_MS);
	writeSession(null);

	/** The close stops the heartbeat, then writes why. */
	session.on(voice.AgentSessionEventTypes.Close, ({ reason }) => {
		clearInterval(heartbeat);
		onClose(closeSession(reason));
	});
}

/**
 * Keeps the call's session in D1 (trackSession) when the call holds an interview, from before it
 * starts. A playground test call holds none: its plan keeps its own record from its start
 * (tasks/playground.ts, playground/session.ts).
 *
 *   { task: "screening-interview", interviewId: "7c1e…", … } → its session kept, and a look as it closes
 *   { task: "playground-call", … }                          → nothing here
 */
export function trackInterviewSession({
	metadata,
	session,
	roomSid,
	onClose,
}: {
	/** The call's dispatch. */
	metadata: AgentMetadata;
	/** The call's session. */
	session: voice.AgentSession;
	/** This instance of the call's room. */
	roomSid: string;
	/** Told what to wait for once the session closes. */
	onClose: (closing: Promise<void>) => void;
}): void {
	if (metadata.task === "playground-call") return;
	trackSession({
		session,
		applicationId: metadata.applicationId,
		interviewId: metadata.interviewId,
		deployment: metadata.deployment,
		roomSid,
		onClose,
	});
}
