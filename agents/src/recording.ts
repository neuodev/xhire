import { type JobContext, log } from "@livekit/agents";
import {
	ParticipantKind,
	type RemoteParticipant,
	type RemoteTrackPublication,
	RoomEvent,
	TrackSource,
} from "@livekit/rtc-node";
import { type BucketName, once, type RetryPolicy, reachFromDocker, safe } from "@xhire/common";
import {
	DirectFileOutput,
	EgressClient,
	type EgressInfo,
	EncodedFileOutput,
	EncodedFileType,
	S3Upload,
} from "livekit-server-sdk";

import type { CallFolder } from "@/archive";
import { config } from "@/config";

/**
 * Records a call with LiveKit Egress, which uploads to the bucket each request names (upload): the
 * call's deployment's, `xhire` or `xhire-preview`, R2's in production; web's local `xhire` through
 * r2dev in development (docker-compose.yml). The files go in the call's folder (archive.ts),
 * beside its request and transcript:
 *
 *   applications/<application id>/interviews/<kind>/calls/audio-<start>.ogg               both voices, mixed
 *   applications/<application id>/interviews/<kind>/calls/camera-<track id>-<start>.webm  the candidate's camera
 *
 * A playground test call's go in its own folder, by the same names: playground/calls/<call id>/.
 *
 * <start> is when Egress started the file, in UTC to the millisecond (Egress's `{utc}`):
 * 20261017153012345 for 2026-10-17 15:30:12.345. It keeps every file apart, as each time the
 * candidate joins the interview's room again its calls are recorded into the same folder; a name
 * without it would be overwritten.
 *
 * The audio is an audio-only room composite with no layout, which Egress mixes without Chrome.
 * The camera is copied as the browser encoded it, so Egress picks its extension: .webm for VP8
 * or VP9, .mp4 for H.264. A camera published again, as a new track (the browser rejoining after
 * a dropped connection), gets a file of its own.
 *
 * Egress runs in containers the containers Worker starts on demand, one per interview: on
 * Cloudflare in production, in local Docker in development (`pnpm containers dev`). Each
 * recording first asks the Worker to wake the room's container (POST /egress), then tries to
 * start, a few times, while the fresh Egress registers with LiveKit.
 *
 * A recording that fails to start is logged and the call goes on: the interview matters more
 * than its recording.
 */

/** LiveKit's Egress API, on the server the agent connects to; made at the first recording. */
const egress = once(() => {
	const { url, apiKey, apiSecret } = config.livekit();
	return new EgressClient(url, apiKey, apiSecret);
});

/**
 * How long the containers Worker may take to wake a container, in ms: a cold start pulls Egress's 1.2 GB
 * image, which the container must be up from before its health port answers.
 */
const WAKE_TIMEOUT_MS = 120_000;

/**
 * How a recording is tried again: a woken Egress answers its health check a moment before it
 * takes recordings from LiveKit, and until then a start fails with "no response from servers".
 * 5 attempts 2 s apart wait up to 4 × 2 = 8 s.
 */
const START_RETRY: RetryPolicy = {
	maximumAttempts: 5,
	initialInterval: "2s",
	backoffCoefficient: 1,
	maximumInterval: "2s",
};

/**
 * Wakes the room's Egress container through the containers Worker, and returns once Egress is
 * up. Waking it again, for the room's next recording, finds it running.
 */
async function wake(room: string): Promise<void> {
	const containers = config.containers();
	const response = await fetch(new URL("/egress", containers.url), {
		method: "POST",
		headers: { authorization: `Bearer ${containers.token}`, "content-type": "application/json" },
		body: JSON.stringify({ room }),
		signal: AbortSignal.timeout(WAKE_TIMEOUT_MS),
	});
	if (!response.ok)
		throw new Error(
			`The containers Worker could not wake Egress: ${response.status} ${await response.text()}`,
		);
}

/** R2 has one region, which the S3 API calls auto; r2dev takes any. */
const R2_REGION = "auto";

/**
 * Where a recording uploads: the call's folder's bucket, its deployment's, named in each request,
 * as LiveKit hands a recording to whichever Egress is free, whose own settings name main's bucket.
 * Egress reaches the S3 API from its container (reachFromDocker), as its settings do:
 *   production, xhire-preview → https://<account>.r2.cloudflarestorage.com, bucket xhire-preview
 *   development, xhire        → http://host.docker.internal:9100, bucket xhire
 */
function upload(bucket: BucketName): { case: "s3"; value: S3Upload } {
	const r2 = config.r2();
	return {
		case: "s3",
		value: new S3Upload({
			accessKey: r2.accessKeyId,
			secret: r2.secretAccessKey,
			region: R2_REGION,
			endpoint: reachFromDocker(r2.endpoint),
			bucket,
			forcePathStyle: true,
		}),
	};
}

/** The name of the room the job is in, which it has once the agent has connected. */
function readRoomName(ctx: JobContext): string {
	const name = ctx.room.name;
	if (name === undefined) throw new Error("A room has no name until the agent connects to it");
	return name;
}

/**
 * Records the room the job is in into the call's `folder` (archive.ts, buildCallFolder): its audio
 * from now on, and every camera the candidate publishes, already or later. Every recording is
 * stopped when the job shuts down; Egress also ends them by itself when the room closes.
 */
export function record(ctx: JobContext, folder: CallFolder): void {
	const room = readRoomName(ctx);
	/** The egresses started, to stop on shutdown. */
	const started = new Set<string>();

	/** Wakes Egress, then starts one recording, keeping its id, or logs why it could not. */
	async function start(what: string, request: () => Promise<EgressInfo>): Promise<void> {
		const result = await safe(async () => {
			await wake(room);
			// fail, fail, succeed → its answer, after two waits; the last failure is the one thrown.
			return safe(request, START_RETRY).unwrap();
		});
		if (result.succeeded()) started.add(result.unwrap().egressId);
		else log().error({ err: result.error(), room }, `could not record ${what}`);
	}

	/** Records a published track if it is a person's camera: not an agent's, nor Egress's. */
	function recordCamera(publication: RemoteTrackPublication, participant: RemoteParticipant): void {
		const track = publication.sid;
		if (participant.kind !== ParticipantKind.STANDARD) return;
		if (publication.source !== TrackSource.SOURCE_CAMERA || track === undefined) return;
		const output = new DirectFileOutput({
			filepath: folder.camera(track),
			output: upload(folder.bucket),
		});
		void start("the camera", () => egress().startTrackEgress(room, output, track));
	}

	/** Both voices, mixed into one Ogg file from now on. */
	const audio = new EncodedFileOutput({
		fileType: EncodedFileType.OGG,
		filepath: folder.audio(),
		output: upload(folder.bucket),
	});
	void start("the audio", () =>
		egress().startRoomCompositeEgress(room, audio, { audioOnly: true }),
	);

	/** The cameras already published, then every one published from now on. */
	for (const participant of ctx.room.remoteParticipants.values())
		for (const publication of participant.trackPublications.values())
			recordCamera(publication, participant);
	ctx.room.on(RoomEvent.TrackPublished, recordCamera);

	// A camera's recording ends with its track, so stopping it again fails; that is expected.
	ctx.addShutdownCallback(async () => {
		await Promise.all([...started].map((id) => safe(() => egress().stopEgress(id))));
	});
}
