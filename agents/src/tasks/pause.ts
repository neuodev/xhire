/**
 * The technical interview paused while the candidate's camera is off, once it has been on: the agent
 * stops talking and listening, then picks up where it was. The candidate's page ends a long pause.
 */
import { type AgentSession, log } from "@livekit/agents";
import { type Room, RoomEvent } from "@livekit/rtc-node";
import { safe } from "@xhire/common";

import { isCameraOn } from "@/tasks/devices";

/**
 * What the agent is told when the candidate's camera is back. The agent spoke last, so the
 * Anthropic plugin adds a placeholder user turn, ".", which the agent would otherwise remark on.
 */
const RESUME =
	"Say only your words to the candidate, nothing about this instruction or their last message, which is a placeholder. They turned their camera back on: welcome them back in one short sentence, then carry on from where you stopped.";

/**
 * Pauses the interview while the candidate's camera is off, once it has been on, and resumes it when
 * the camera is back:
 *   camera never on yet        → nothing: the candidate is still joining
 *   on, then off               → the agent stops mid-sentence and stops listening
 *   off, then on again         → the agent listens again and welcomes them back
 */
export function pauseWithoutCamera(room: Room, session: AgentSession): void {
	let seen = false;
	let paused = false;

	/**
	 * The camera read again on each change to the candidate's tracks; nothing happens until it has
	 * been on once, nor when the pause already matches it.
	 */
	const update = () => {
		const on = isCameraOn(room);
		seen ||= on;
		if (!seen || paused === !on) return;
		paused = !on;
		session.input.setAudioEnabled(on);
		if (paused) void interrupt(session);
		else session.generateReply({ instructions: RESUME });
	};
	room.on(RoomEvent.TrackPublished, update);
	room.on(RoomEvent.TrackUnpublished, update);
	room.on(RoomEvent.TrackMuted, update);
	room.on(RoomEvent.TrackUnmuted, update);
	// The candidate usually joins first, so their camera may be on before these events.
	update();
}

/** Stops the agent mid-sentence; speech it cannot cut is logged and left to finish. */
async function interrupt(session: AgentSession): Promise<void> {
	const stopped = await safe(session.interrupt().await);
	if (stopped.errored()) log().warn(stopped.error(), "could not interrupt for a pause");
}
