import { log } from "@livekit/agents";
import { ParticipantKind, TrackSource } from "@livekit/rtc-node";
import { job, type Later, participant, publication } from "@test/livekit";
import { DirectFileOutput, EgressInfo, EncodedFileOutput, S3Upload } from "livekit-server-sdk";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CallFolder } from "@/archive";

/** LiveKit's Egress API, faked: what each recording asks of it. */
const egress = vi.hoisted(() => ({
	made: vi.fn(),
	startRoomCompositeEgress: vi.fn(),
	startTrackEgress: vi.fn(),
	stopEgress: vi.fn(),
}));

vi.mock("livekit-server-sdk", async (importOriginal) => {
	const sdk = await importOriginal<typeof import("livekit-server-sdk")>();
	class EgressClient {
		constructor(...settings: unknown[]) {
			egress.made(...settings);
		}
		startRoomCompositeEgress = egress.startRoomCompositeEgress;
		startTrackEgress = egress.startTrackEgress;
		stopEgress = egress.stopEgress;
	}
	return { ...sdk, EgressClient };
});

/** The wait between a recording's attempts, in ms (recording.ts, START_RETRY). */
const RETRY_WAIT_MS = 2_000;

/** The room every test records. */
const ROOM = "screening-interview-9c1e";

/** The key of the call's folder its files go in, beside its request and transcript (archive.ts). */
const CALLS = "applications/0b6f/interviews/screening/calls";

/**
 * That folder, a preview call's, so its bucket is preview's, and its keys, as buildInterviewFolder
 * gives them (archive.ts).
 */
const FOLDER: CallFolder = {
	bucket: "xhire-preview",
	record: (record, room) => `${CALLS}/${record}-${room}.json`,
	audio: () => `${CALLS}/audio-{utc}`,
	camera: (track) => `${CALLS}/camera-${track}-{utc}`,
};

/**
 * Where each recording uploads, as its request names it: the folder's bucket, `xhire-preview`,
 * through r2dev at http://localhost:9100, which Egress reaches from its Docker container as
 * host.docker.internal, with the S3 keys the environment stubs.
 */
const UPLOAD = {
	case: "s3",
	value: new S3Upload({
		accessKey: "r2-key",
		secret: "r2-secret",
		region: "auto",
		endpoint: "http://host.docker.internal:9100",
		bucket: "xhire-preview",
		forcePathStyle: true,
	}),
};

/** The one listener a job registered of `kind`, which a test then calls: it fails if none was. */
function only<T>(registered: T[]): T {
	const [first] = registered;
	if (first === undefined || registered.length !== 1)
		throw new Error(`expected one callback, got ${registered.length}`);
	return first;
}

/** Shuts the job down, as LiveKit does when it ends. */
async function shutdown(later: Later): Promise<void> {
	await Promise.all(later.shutdown.map((callback) => callback()));
}

/** recording.ts imported anew, so its Egress client is made again. */
async function freshRecording() {
	vi.resetModules();
	return import("@/recording");
}

beforeEach(() => {
	vi.stubEnv("LIVEKIT_API_KEY", "devkey");
	vi.stubEnv("LIVEKIT_API_SECRET", "secret");
	vi.stubEnv("EGRESS_TOKEN", "egress-token");
	vi.stubEnv("R2_ACCESS_KEY_ID", "r2-key");
	vi.stubEnv("R2_SECRET_ACCESS_KEY", "r2-secret");
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => new Response(null, { status: 204 })),
	);
	egress.startRoomCompositeEgress.mockResolvedValue(new EgressInfo({ egressId: "EG_audio" }));
	egress.startTrackEgress.mockResolvedValue(new EgressInfo({ egressId: "EG_camera" }));
	egress.stopEgress.mockResolvedValue(new EgressInfo());
});

it("records nothing in a room it has not joined", async () => {
	const { record } = await freshRecording();
	const { ctx } = job({ name: undefined, people: [] });
	expect(() => record(ctx, FOLDER)).toThrow("A room has no name until the agent connects to it");
});

describe("the audio", () => {
	it("wakes Egress through the containers Worker, then records both voices into one file", async () => {
		const { record } = await freshRecording();
		record(job({ name: ROOM, people: [] }).ctx, FOLDER);
		await vi.waitFor(() => expect(egress.startRoomCompositeEgress).toHaveBeenCalled());
		expect(fetch).toHaveBeenCalledWith(new URL("http://localhost:8788/egress"), {
			method: "POST",
			headers: { authorization: "Bearer egress-token", "content-type": "application/json" },
			body: JSON.stringify({ room: ROOM }),
			signal: expect.any(AbortSignal),
		});
		expect(egress.made).toHaveBeenCalledWith("ws://localhost:7880", "devkey", "secret");
		expect(egress.startRoomCompositeEgress).toHaveBeenCalledWith(
			ROOM,
			expect.any(EncodedFileOutput),
			{ audioOnly: true },
		);
		expect(egress.startRoomCompositeEgress).toHaveBeenCalledWith(
			ROOM,
			expect.objectContaining({ filepath: `${CALLS}/audio-{utc}`, output: UPLOAD }),
			{ audioOnly: true },
		);
	});

	it("tries again while the woken Egress is not yet taking recordings", async () => {
		egress.startRoomCompositeEgress
			.mockRejectedValueOnce(new Error("no response from servers"))
			.mockRejectedValueOnce(new Error("no response from servers"));
		const { record } = await freshRecording();
		const { ctx, later } = job({ name: ROOM, people: [] });
		vi.useFakeTimers();
		record(ctx, FOLDER);
		await vi.advanceTimersByTimeAsync(0);
		expect(egress.startRoomCompositeEgress).toHaveBeenCalledTimes(1);
		/** 3 tries, so 2 waits of 2 s between them: the 2nd comes 2 s after the 1st, not before. */
		await vi.advanceTimersByTimeAsync(RETRY_WAIT_MS - 1);
		expect(egress.startRoomCompositeEgress).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(1 + RETRY_WAIT_MS);
		expect(egress.startRoomCompositeEgress).toHaveBeenCalledTimes(3);
		vi.useRealTimers();
		await shutdown(later);
		expect(egress.stopEgress).toHaveBeenCalledWith("EG_audio");
	});

	it("gives up after 5 tries, logs why, and the call goes on", async () => {
		const error = vi.spyOn(log(), "error");
		egress.startRoomCompositeEgress.mockRejectedValue(new Error("no response from servers"));
		const { record } = await freshRecording();
		vi.useFakeTimers();
		record(job({ name: ROOM, people: [] }).ctx, FOLDER);
		/** 5 tries, so 4 waits of 2 s between them. */
		await vi.advanceTimersByTimeAsync(4 * RETRY_WAIT_MS);
		vi.useRealTimers();
		expect(egress.startRoomCompositeEgress).toHaveBeenCalledTimes(5);
		expect(error).toHaveBeenCalledWith(
			{ err: new Error("no response from servers"), room: ROOM },
			"could not record the audio",
		);
	});

	it("logs why when the Worker cannot wake Egress", async () => {
		const error = vi.spyOn(log(), "error");
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => new Response("no capacity", { status: 503 })),
		);
		const { record } = await freshRecording();
		record(job({ name: ROOM, people: [] }).ctx, FOLDER);
		await vi.waitFor(() => expect(error).toHaveBeenCalled());
		expect(egress.startRoomCompositeEgress).not.toHaveBeenCalled();
		expect(error).toHaveBeenCalledWith(
			{
				err: new Error("The containers Worker could not wake Egress: 503 no capacity"),
				room: ROOM,
			},
			"could not record the audio",
		);
	});
});

describe("the cameras", () => {
	it("records each person's camera already published, as the browser encoded it", async () => {
		const { record } = await freshRecording();
		const people = [participant([publication("TR_cam")])];
		record(job({ name: ROOM, people }).ctx, FOLDER);
		await vi.waitFor(() => expect(egress.startTrackEgress).toHaveBeenCalled());
		expect(egress.startTrackEgress).toHaveBeenCalledWith(
			ROOM,
			expect.any(DirectFileOutput),
			"TR_cam",
		);
		expect(egress.startTrackEgress).toHaveBeenCalledWith(
			ROOM,
			expect.objectContaining({ filepath: `${CALLS}/camera-TR_cam-{utc}`, output: UPLOAD }),
			"TR_cam",
		);
	});

	it("records a camera published later, as a new track after a rejoin", async () => {
		const { record } = await freshRecording();
		const { ctx, later } = job({ name: ROOM, people: [] });
		record(ctx, FOLDER);
		only(later.published)(publication("TR_again"), participant([]));
		await vi.waitFor(() => expect(egress.startTrackEgress).toHaveBeenCalled());
		expect(egress.startTrackEgress).toHaveBeenCalledWith(ROOM, expect.anything(), "TR_again");
	});

	it.each([
		["an agent's camera", "TR_agent", TrackSource.SOURCE_CAMERA, ParticipantKind.AGENT],
		["Egress's own track", "TR_egress", TrackSource.SOURCE_CAMERA, ParticipantKind.EGRESS],
		["a microphone", "TR_mic", TrackSource.SOURCE_MICROPHONE, ParticipantKind.STANDARD],
		["a camera with no id yet", undefined, TrackSource.SOURCE_CAMERA, ParticipantKind.STANDARD],
	])("skips %s", async (_, sid, source, kind) => {
		const { record } = await freshRecording();
		const track = publication(sid, source);
		const { ctx, later } = job({ name: ROOM, people: [participant([track], kind)] });
		record(ctx, FOLDER);
		only(later.published)(track, participant([], kind));
		await vi.waitFor(() => expect(egress.startRoomCompositeEgress).toHaveBeenCalled());
		expect(egress.startTrackEgress).not.toHaveBeenCalled();
	});
});

it("stops every recording when the job shuts down, even those already ended", async () => {
	egress.stopEgress.mockRejectedValueOnce(new Error("egress already ended"));
	const { record } = await freshRecording();
	const { ctx, later } = job({ name: ROOM, people: [participant([publication("TR_cam")])] });
	record(ctx, FOLDER);
	await vi.waitFor(() => expect(egress.startTrackEgress).toHaveBeenCalled());
	await vi.waitFor(() => expect(egress.startRoomCompositeEgress).toHaveBeenCalled());
	await expect(shutdown(later)).resolves.toBeUndefined();
	expect(egress.stopEgress).toHaveBeenCalledWith("EG_audio");
	expect(egress.stopEgress).toHaveBeenCalledWith("EG_camera");
});
