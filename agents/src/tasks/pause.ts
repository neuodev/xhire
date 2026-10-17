import { type AgentSession, log } from "@livekit/agents";
import { type Room, RoomEvent, TrackSource } from "@livekit/rtc-node";
import { safePromise } from "@xhire/common";

/** What the agent is told when the candidate's camera is back. */
const RESUME =
	"The candidate turned their camera back on. Welcome them back in one short sentence, then carry on from where you stopped.";

/**
 * Pauses the interview while the candidate's camera is off, once it has been on: the agent stops
 * talking and listening, then picks up where it was. The candidate's page ends a long pause.
 */
export function pauseWithoutCamera(room: Room, session: AgentSession): void {
	let seen = false;
	let paused = false;
	const update = () => {
		const on = cameraOn(room);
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
	const stopped = await safePromise(session.interrupt().await);
	if (stopped.errored()) log().warn(stopped.error(), "could not interrupt for a pause");
}

/** Whether a candidate in the room shows their camera. */
function cameraOn(room: Room): boolean {
	return [...room.remoteParticipants.values()].some((participant) =>
		[...participant.trackPublications.values()].some(
			(publication) => publication.source === TrackSource.SOURCE_CAMERA && !publication.muted,
		),
	);
}
