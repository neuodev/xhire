import { type JobContext, log } from "@livekit/agents";
import {
	ParticipantKind,
	type RemoteParticipant,
	type RemoteTrackPublication,
	RoomEvent,
	TrackSource,
} from "@livekit/rtc-node";
import { safeAsync } from "@xhire/common";
import {
	DirectFileOutput,
	EgressClient,
	type EgressInfo,
	EncodedFileOutput,
	EncodedFileType,
} from "livekit-server-sdk";

import { config } from "@/config";

/**
 * Records a call with LiveKit Egress, which uploads to the bucket in its own settings: the
 * `xhire` bucket, web's local one through r2dev in development (docker-compose.yml), R2's in
 * production. Each call has its folder:
 *
 *   recordings/<application id>/<room>/audio-<start>.ogg                  both voices, mixed
 *   recordings/<application id>/<room>/camera-<track id>-<start>.webm     the candidate's camera
 *
 * <start> is when Egress started the file, in UTC to the millisecond (Egress's `{utc}`):
 * 20261017153012345 for 2026-10-17 15:30:12.345. It keeps every file apart, even when the
 * agent's job is restarted in the same room and starts recording it again; a name without it
 * would be overwritten.
 *
 * The audio is an audio-only room composite with no layout, which Egress mixes without Chrome.
 * The camera is copied as the browser encoded it, so Egress picks its extension: .webm for VP8
 * or VP9, .mp4 for H.264. A camera published again, as a new track (the browser rejoining after
 * a dropped connection), gets a file of its own.
 *
 * A recording that fails to start is logged and the call goes on: the interview matters more
 * than its recording.
 */

/** LiveKit's Egress API, on the server the agent connects to. */
const egress = new EgressClient(config.livekitUrl, config.livekitApiKey, config.livekitApiSecret);

/**
 * The folder of one call's files in the bucket:
 *   recordingFolder("0b6f…", "screening-interview-9c1e…") → recordings/0b6f…/screening-interview-9c1e…
 */
export function recordingFolder(applicationId: string, room: string): string {
	return `recordings/${applicationId}/${room}`;
}

/** The name of the room the job is in, which it has once the agent has connected. */
function roomName(ctx: JobContext): string {
	const { name } = ctx.room;
	if (name === undefined) throw new Error("A room has no name until the agent connects to it");
	return name;
}

/**
 * Records the room the job is in: its audio from now on, and every camera the candidate
 * publishes, already or later. Every recording is stopped when the job shuts down; Egress also
 * ends them by itself when the room closes.
 */
export function record(ctx: JobContext, applicationId: string): void {
	const room = roomName(ctx);
	const folder = recordingFolder(applicationId, room);
	/** The egresses started, to stop on shutdown. */
	const started = new Set<string>();

	/** Starts one recording, keeping its id, or logs why it could not. */
	async function start(what: string, request: () => Promise<EgressInfo>): Promise<void> {
		const result = await safeAsync(request);
		if (result.succeeded()) started.add(result.unwrap().egressId);
		else log().error({ err: result.error(), room }, `could not record ${what}`);
	}

	/** Records a published track if it is a person's camera: not an agent's, nor Egress's. */
	function recordCamera(publication: RemoteTrackPublication, participant: RemoteParticipant): void {
		const track = publication.sid;
		if (participant.kind !== ParticipantKind.STANDARD) return;
		if (publication.source !== TrackSource.SOURCE_CAMERA || track === undefined) return;
		const output = new DirectFileOutput({ filepath: `${folder}/camera-${track}-{utc}` });
		void start("the camera", () => egress.startTrackEgress(room, output, track));
	}

	const audio = new EncodedFileOutput({
		fileType: EncodedFileType.OGG,
		filepath: `${folder}/audio-{utc}`,
	});
	void start("the audio", () => egress.startRoomCompositeEgress(room, audio, { audioOnly: true }));
	for (const participant of ctx.room.remoteParticipants.values())
		for (const publication of participant.trackPublications.values())
			recordCamera(publication, participant);
	ctx.room.on(RoomEvent.TrackPublished, recordCamera);

	// A camera's recording ends with its track, so stopping it again fails; that is expected.
	ctx.addShutdownCallback(async () => {
		await Promise.all([...started].map((id) => safeAsync(() => egress.stopEgress(id))));
	});
}
