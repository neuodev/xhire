/**
 * Recording a real call: a room on the local LiveKit, a candidate publishing a camera and a mic,
 * another agent publishing a camera, and the containers Worker waking a real Egress, which uploads
 * to the local bucket under applications/<id>/interviews/screening/calls/, an application apart
 * each run. Needs the local stack running.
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
import { ApplicationIdSchema } from "@xhire/common";
import { AccessToken, EgressClient, type EgressInfo } from "livekit-server-sdk";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { buildInterviewFolder } from "@/archive";
import { config } from "@/config";

/** A camera's frames: 160 × 120 RGBA, 4 bytes a pixel, 10 a second. */
const WIDTH = 160;
const HEIGHT = 120;
const BYTES_PER_PIXEL = 4;
const FRAME_EVERY_MS = 100;

/** A mic's frames: 10 ms of 48 kHz mono silence, 480 samples each. */
const SAMPLE_RATE = 48_000;
const AUDIO_FRAME_MS = 10;
const SAMPLES_PER_FRAME = (SAMPLE_RATE * AUDIO_FRAME_MS) / 1000;

/** How long Egress may take to start or stop a recording, in ms: a cold container pulls 1.2 GB. */
const EGRESS_TIMEOUT_MS = 200_000;

/** How often Egress's recordings are listed while waiting on them, in ms. */
const POLL_EVERY_MS = 2_000;

/** The room every test here records, fresh each run. */
const ROOM = `integration-${randomUUID()}`;

/** The call's folder the recordings go in, under an application of its own each run. */
const FOLDER = buildInterviewFolder({
	applicationId: ApplicationIdSchema.parse(randomUUID()),
	task: "screening-interview",
});

/** Timers pushing frames, stopped at the end. */
const pumps: NodeJS.Timeout[] = [];

/** Rooms joined, left at the end. */
const rooms: Room[] = [];

/** A token to join ROOM as `identity`, an agent when `agent` is set. */
async function token(identity: string, agent = false): Promise<string> {
	const livekit = config.livekit();
	const access = new AccessToken(livekit.apiKey, livekit.apiSecret, { identity });
	access.addGrant({ roomJoin: true, room: ROOM, canPublish: true, canSubscribe: true, agent });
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

/** Egress's recordings of ROOM still running. */
function active(): Promise<EgressInfo[]> {
	const livekit = config.livekit();
	const egress = new EgressClient(livekit.url, livekit.apiKey, livekit.apiSecret);
	return egress.listEgress({ roomName: ROOM, active: true });
}

/** The tracks Egress records on their own, by id; the room's audio is not among them. */
function trackIds(recordings: EgressInfo[]): string[] {
	return recordings.flatMap((info) =>
		info.request.case === "track" ? [info.request.value.trackId] : [],
	);
}

/** Whether a recording of the room's mixed audio runs. */
function recordsAudio(recordings: EgressInfo[]): boolean {
	return recordings.some((info) => info.request.case === "roomComposite");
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

afterAll(async () => {
	for (const pump of pumps) clearInterval(pump);
	await Promise.all(rooms.map((room) => room.disconnect()));
});

describe("a call", () => {
	it("is recorded whole: the audio, and each person's camera, already published or later", async () => {
		const { record } = await freshRecording();
		const job = jobOf(agent);
		record(job.ctx, FOLDER);
		await vi.waitFor(
			async () => {
				const recordings = await active();
				expect(recordsAudio(recordings)).toBe(true);
				expect(trackIds(recordings)).toEqual([camera]);
			},
			{ timeout: EGRESS_TIMEOUT_MS, interval: POLL_EVERY_MS },
		);

		/** A camera published again, as a browser does after a dropped connection, has its own. */
		const again = await publishCamera(candidate, "camera-again");
		await vi.waitFor(
			async () => expect(trackIds(await active()).sort()).toEqual([camera, again].sort()),
			{ timeout: EGRESS_TIMEOUT_MS, interval: POLL_EVERY_MS },
		);

		/** A camera with no id, which LiveKit never sends, is left alone. */
		agent.emit(RoomEvent.TrackPublished, publication(undefined), participant([]));
		expect(trackIds(await active()).sort()).toEqual([camera, again].sort());

		await job.shutdown();
		await vi.waitFor(async () => expect(await active()).toEqual([]), {
			timeout: EGRESS_TIMEOUT_MS,
			interval: POLL_EVERY_MS,
		});
	});
});

describe("a recording that cannot start", () => {
	it("is logged when the containers Worker refuses to wake Egress, and the call goes on", async () => {
		vi.stubEnv("EGRESS_TOKEN", "not-the-token");
		const error = vi.spyOn(log(), "error");
		const { record } = await freshRecording();
		record(jobOf(agent).ctx, FOLDER);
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
	});

	it("is tried 5 times, 2 s apart, then logged, when LiveKit refuses it", async () => {
		vi.stubEnv("LIVEKIT_API_SECRET", "not-the-secret");
		const error = vi.spyOn(log(), "error");
		const { record } = await freshRecording();
		record(jobOf(agent).ctx, FOLDER);
		await vi.waitFor(
			() =>
				expect(error).toHaveBeenCalledWith(
					{ err: expect.any(Error), room: ROOM },
					"could not record the audio",
				),
			{ timeout: EGRESS_TIMEOUT_MS, interval: POLL_EVERY_MS },
		);
		expect(await active()).toEqual([]);
	});
});
