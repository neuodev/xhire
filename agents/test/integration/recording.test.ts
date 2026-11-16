/**
 * Recording a real call's tracks: a room on the local LiveKit, a candidate publishing a camera and a
 * mic, and another agent publishing a camera, which the agent sees as LiveKit tells it. What the
 * recordings need beyond the room is faked, so no container runs: the containers Worker that wakes
 * Egress (its POST /egress, through fetch), and LiveKit's Egress API (livekit-server-sdk's
 * EgressClient), which keeps what each recording asks of it. Needs the local LiveKit running.
 */
import { randomUUID } from "node:crypto";
import { log } from "@livekit/agents";
import {
	AudioFrame,
	AudioSource,
	LocalAudioTrack,
	LocalVideoTrack,
	type RemoteParticipant,
	Room,
	RoomEvent,
	TrackPublishOptions,
	TrackSource,
	VideoBufferType,
	VideoFrame,
	VideoSource,
} from "@livekit/rtc-node";
import { jobOf, participant, publication } from "@test/livekit";
import { ApplicationIdSchema, type Deployment, HOSTS_BY_ENVIRONMENT } from "@xhire/common";
import {
	AccessToken,
	DirectFileOutput,
	EgressInfo,
	EncodedFileOutput,
	EncodedFileType,
	S3Upload,
} from "livekit-server-sdk";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildInterviewFolder, type CallFolder } from "@/archive";
import { config } from "@/config";

/** LiveKit's Egress API, faked: what each recording asks of it. */
const egress = vi.hoisted(() => ({
	startRoomCompositeEgress: vi.fn(),
	startTrackEgress: vi.fn(),
	stopEgress: vi.fn(),
}));

vi.mock("livekit-server-sdk", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("livekit-server-sdk")>();
	class EgressClient {
		startRoomCompositeEgress = egress.startRoomCompositeEgress;
		startTrackEgress = egress.startTrackEgress;
		stopEgress = egress.stopEgress;
	}
	return { ...sdk, EgressClient };
});

/** A camera's frames: 160 × 120 RGBA, 4 bytes a pixel, 10 a second. */
const WIDTH = 160;
const HEIGHT = 120;
const BYTES_PER_PIXEL = 4;
const FRAME_EVERY_MS = 100;

/** A mic's frames: 10 ms of 48 kHz mono silence, 480 samples each. */
const SAMPLE_RATE = 48_000;
const AUDIO_FRAME_MS = 10;
const SAMPLES_PER_FRAME = (SAMPLE_RATE * AUDIO_FRAME_MS) / 1000;

/** How long a recording refused 5 times takes to be given up, in ms: 4 waits of 2 s, and slack. */
const GIVE_UP_MS = 15_000;

/** The token the faked containers Worker takes, which the agent presents as EGRESS_TOKEN. */
const EGRESS_TOKEN = "egress-token";

/** The S3 keys every upload is signed with, as the agent's environment holds them. */
const R2_KEYS = { accessKey: "r2-key", secret: "r2-secret" };

/** The room every test here records, fresh each run. */
const ROOM = `integration-${randomUUID()}`;

/** A call's folder, its application's own, on the deployment's bucket. */
function folderOf(deployment: Deployment): CallFolder {
	return buildInterviewFolder({
		applicationId: ApplicationIdSchema.parse(randomUUID()),
		task: "screening-interview",
		deployment,
	});
}

/**
 * Where a recording of a call in `folder` uploads, as its request names it: the folder's bucket,
 * through r2dev at http://localhost:9100, which Egress reaches from its container as
 * host.docker.internal.
 */
function uploadTo(folder: CallFolder): { case: "s3"; value: S3Upload } {
	return {
		case: "s3",
		value: new S3Upload({
			...R2_KEYS,
			region: "auto",
			endpoint: "http://host.docker.internal:9100",
			bucket: folder.bucket,
			forcePathStyle: true,
		}),
	};
}

/** Timers pushing frames, stopped at the end. */
const pumps: NodeJS.Timeout[] = [];

/** Rooms joined, left at the end. */
const rooms: Room[] = [];

/**
 * A token to join ROOM as `identity`; an agent's, when `agent` is set, of the agent kind, which is
 * what LiveKit tells the others a participant is (the `agent` grant alone leaves it standard).
 */
async function token(identity: string, agent = false): Promise<string> {
	const livekit = config.livekit();
	const access = new AccessToken(livekit.apiKey, livekit.apiSecret, { identity });
	access.addGrant({ roomJoin: true, room: ROOM, canPublish: true, canSubscribe: true, agent });
	if (agent) access.kind = "agent";
	return access.toJwt();
}

/** Joins ROOM as `identity`. */
async function join(identity: string, agent = false): Promise<Room> {
	const room = new Room();
	await room.connect(config.livekit().url, await token(identity, agent), {
		autoSubscribe: false,
		dynacast: false,
	});
	rooms.push(room);
	return room;
}

/** Publishes a camera from `room`, its frames flowing until the end; returns its track id. */
async function publishCamera(room: Room, name: string): Promise<string> {
	const source = new VideoSource(WIDTH, HEIGHT);
	const track = LocalVideoTrack.createVideoTrack(name, source);
	const options = new TrackPublishOptions({ source: TrackSource.SOURCE_CAMERA });
	const published = await room.localParticipant?.publishTrack(track, options);
	const pixels = new Uint8Array(WIDTH * HEIGHT * BYTES_PER_PIXEL);
	pumps.push(
		setInterval(() => {
			source.captureFrame(new VideoFrame(pixels, WIDTH, HEIGHT, VideoBufferType.RGBA));
		}, FRAME_EVERY_MS),
	);
	if (published?.sid === undefined) throw new Error("the camera should have been published");
	return published.sid;
}

/** Publishes a silent mic from `room`; returns its track id. */
async function publishMic(room: Room): Promise<string> {
	const source = new AudioSource(SAMPLE_RATE, 1);
	const track = LocalAudioTrack.createAudioTrack("mic", source);
	const options = new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE });
	const published = await room.localParticipant?.publishTrack(track, options);
	const silence = new Int16Array(SAMPLES_PER_FRAME);
	pumps.push(
		setInterval(() => {
			void source.captureFrame(new AudioFrame(silence, SAMPLE_RATE, 1, SAMPLES_PER_FRAME));
		}, AUDIO_FRAME_MS),
	);
	if (published?.sid === undefined) throw new Error("the mic should have been published");
	return published.sid;
}

/**
 * The containers Worker, faked: POST /egress wakes the room's Egress, 204, for the agent's token;
 * any other token is refused, 401, as the Worker refuses it. Every other request goes out as it was.
 */
function fakeContainersWorker(): void {
	const wake = new URL("/egress", HOSTS_BY_ENVIRONMENT.development.containers).href;
	const send = globalThis.fetch;
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		if (String(input) !== wake) return send(input, init);
		const authorized = new Headers(init?.headers).get("authorization") === `Bearer ${EGRESS_TOKEN}`;
		if (!authorized) return new Response("unauthorized", { status: 401 });
		return new Response(null, { status: 204 });
	});
}

/** The tracks each camera recording asked for, in the order they were asked. */
function recordedTracks(): unknown[] {
	return egress.startTrackEgress.mock.calls.map(([, , track]) => track);
}

/** recording.ts imported anew, so its Egress client is made from the environment now. */
async function freshRecording() {
	vi.resetModules();
	return import("@/recording");
}

/** The agent's own connection, the candidate's, and another agent's, with their tracks. */
let agent: Room;
let candidate: Room;
let camera: string;
let mic: string;
let agentCamera: string;

beforeAll(async () => {
	agent = await join("interviewer", true);
	candidate = await join("candidate");
	const other = await join("assistant", true);
	[camera, mic, agentCamera] = await Promise.all([
		publishCamera(candidate, "camera"),
		publishMic(candidate),
		publishCamera(other, "assistant-camera"),
	]);
	/** The agent sees both, and their tracks, before it starts recording. */
	await vi.waitFor(() => {
		const people = [...agent.remoteParticipants.values()];
		const tracks = people.flatMap((person: RemoteParticipant) => [
			...person.trackPublications.keys(),
		]);
		expect(tracks).toEqual(expect.arrayContaining([camera, mic, agentCamera]));
	});
});

beforeEach(() => {
	vi.stubEnv("EGRESS_TOKEN", EGRESS_TOKEN);
	vi.stubEnv("R2_ACCESS_KEY_ID", R2_KEYS.accessKey);
	vi.stubEnv("R2_SECRET_ACCESS_KEY", R2_KEYS.secret);
	fakeContainersWorker();
	egress.startRoomCompositeEgress.mockResolvedValue(new EgressInfo({ egressId: "EG_audio" }));
	egress.startTrackEgress.mockResolvedValue(new EgressInfo({ egressId: "EG_camera" }));
	egress.stopEgress.mockResolvedValue(new EgressInfo());
});

afterAll(async () => {
	for (const pump of pumps) clearInterval(pump);
	await Promise.all(rooms.map((room) => room.disconnect()));
});

describe("a call", () => {
	it("is recorded whole: the audio, and the candidate's camera, already published or later", async () => {
		const folder = folderOf("main");
		const { record } = await freshRecording();
		const job = jobOf(agent);
		record(job.ctx, folder);

		/** The audio mixed into one file, and the candidate's camera alone: no agent's. */
		await vi.waitFor(() => {
			expect(egress.startRoomCompositeEgress).toHaveBeenCalledWith(
				ROOM,
				new EncodedFileOutput({
					fileType: EncodedFileType.OGG,
					filepath: folder.audio(),
					output: uploadTo(folder),
				}),
				{ audioOnly: true },
			);
			expect(egress.startTrackEgress).toHaveBeenCalledWith(
				ROOM,
				new DirectFileOutput({ filepath: folder.camera(camera), output: uploadTo(folder) }),
				camera,
			);
		});
		expect(recordedTracks()).toEqual([camera]);

		/** A camera published again, as a browser does after a dropped connection, has its own. */
		const again = await publishCamera(candidate, "camera-again");
		await vi.waitFor(() => expect(recordedTracks()).toEqual([camera, again]));

		/** A camera with no id, which LiveKit never sends, is left alone. */
		agent.emit(RoomEvent.TrackPublished, publication(undefined), participant([]));
		expect(recordedTracks()).toEqual([camera, again]);

		/** Every recording started is stopped as the job shuts down. */
		await job.shutdown();
		expect(egress.stopEgress).toHaveBeenCalledWith("EG_audio");
		expect(egress.stopEgress).toHaveBeenCalledWith("EG_camera");
	});

	it("uploads a preview call's recordings to preview's bucket", async () => {
		const folder = folderOf("preview");
		const { record } = await freshRecording();
		record(jobOf(agent).ctx, folder);

		await vi.waitFor(() =>
			expect(egress.startRoomCompositeEgress).toHaveBeenCalledWith(
				ROOM,
				expect.objectContaining({ output: uploadTo(folder) }),
				{ audioOnly: true },
			),
		);
		expect(folder.bucket).toBe("xhire-preview");
	});
});

describe("a recording that cannot start", () => {
	it("is logged when the containers Worker refuses to wake Egress, and the call goes on", async () => {
		vi.stubEnv("EGRESS_TOKEN", "not-the-token");
		const error = vi.spyOn(log(), "error");
		const { record } = await freshRecording();
		record(jobOf(agent).ctx, folderOf("main"));
		await vi.waitFor(() =>
			expect(error).toHaveBeenCalledWith(
				{
					err: expect.objectContaining({
						message: expect.stringMatching(/^The containers Worker could not wake Egress: 401/),
					}),
					room: ROOM,
				},
				"could not record the audio",
			),
		);
		expect(egress.startRoomCompositeEgress).not.toHaveBeenCalled();
	});

	it("is tried 5 times, 2 s apart, then logged, when LiveKit refuses it", async () => {
		egress.startRoomCompositeEgress.mockRejectedValue(new Error("no response from servers"));
		const error = vi.spyOn(log(), "error");
		const { record } = await freshRecording();
		record(jobOf(agent).ctx, folderOf("main"));
		await vi.waitFor(
			() =>
				expect(error).toHaveBeenCalledWith(
					{ err: expect.any(Error), room: ROOM },
					"could not record the audio",
				),
			{ timeout: GIVE_UP_MS },
		);
		expect(egress.startRoomCompositeEgress).toHaveBeenCalledTimes(5);
	});
});
