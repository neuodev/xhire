/**
 * The candidate's microphone and camera, as the technical interviewer knows them: read from the
 * candidate's tracks in the room, so their page sends nothing for it. The note before each reply
 * says whether each is on (describeDevices); the agent never replies because of it, as the
 * candidate may have told it already that they are muting, and the model decides from the note.
 */
import { type Room, TrackSource } from "@livekit/rtc-node";

/**
 * Whether a candidate in the room has a track from the source on: published, and not muted.
 *   a camera published, not muted   → camera on
 *   a microphone published, muted   → microphone off
 *   no microphone published at all  → microphone off
 */
function isSourceOn(room: Room, source: TrackSource): boolean {
	return [...room.remoteParticipants.values()].some((participant) =>
		[...participant.trackPublications.values()].some(
			(publication) => publication.source === source && !publication.muted,
		),
	);
}

/** Whether a candidate in the room shows their camera. */
export function isCameraOn(room: Room): boolean {
	return isSourceOn(room, TrackSource.SOURCE_CAMERA);
}

/** Whether a candidate in the room can be heard: their microphone published, and not muted. */
export function isMicrophoneOn(room: Room): boolean {
	return isSourceOn(room, TrackSource.SOURCE_MICROPHONE);
}

/**
 * The note's words on the candidate's microphone and camera, as they are now:
 *   both on                      → "Microphone: on. Camera: on."
 *   microphone muted, camera on  → "Microphone: off. Camera: on."
 */
export function describeDevices(room: Room): string {
	const microphone = isMicrophoneOn(room) ? "on" : "off";
	const camera = isCameraOn(room) ? "on" : "off";
	return `Microphone: ${microphone}. Camera: ${camera}.`;
}
