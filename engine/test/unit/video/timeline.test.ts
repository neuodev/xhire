import { describe, expect, it } from "vitest";

import { buildTimeline, FPS, type Probed, parseRecording, type Span } from "@/video/timeline";

/** 2026-10-17 15:30:12.345 UTC, as Egress names a file started then. */
const START = Date.UTC(2026, 9, 17, 15, 30, 12, 345);

/** The audio's file name, whatever its start, for the expectations to read. */
const AUDIO = "f/audio-1.ogg";

/** The camera's file name, whatever its start. */
const CAMERA = "f/camera-1.webm";

/** The audio's file of a later call, or of a restarted Egress. */
const LATER_AUDIO = "f/audio-2.ogg";

/** The camera's file of a later call, or of a restarted Egress. */
const LATER_CAMERA = "f/camera-2.webm";

/** How long a candidate stays away between two calls, in ms. */
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

/** A packet every half second from `from` to `to`, in seconds. */
function buildPackets({ from, to }: { from: number; to: number }): number[] {
	return Array.from({ length: (to - from) * 2 + 1 }, (_, index) => from + index / 2);
}

/** A recording of `track` under `key`, `start` ms after START. */
function buildRecording(
	track: Probed["track"],
	{
		key,
		start = 0,
		times,
		silences = [],
	}: { key: string; start?: number; times: number[]; silences?: Span[] },
): Probed {
	return { key, track, start: START + start, packets: times, silences };
}

/** The timeline's cuts, leaving out where the mic is muted, which has its own test. */
function buildCuts(recordings: readonly Probed[]) {
	return buildTimeline(recordings).map(({ muted: _, ...cut }) => cut);
}

describe("parseRecording", () => {
	it("reads the track and start of an audio file", () => {
		const key = "applications/0b6f/interviews/screening/audio-20261017153012345.ogg";

		expect(parseRecording(key)).toEqual({ key, track: "audio", start: START });
	});

	it.each(["webm", "mp4"])("reads the track and start of a .%s camera file", (ending) => {
		const key = `applications/0b6f/interviews/screening/camera-TR_VC3nmXd6-20261017153012345.${ending}`;

		expect(parseRecording(key)).toEqual({ key, track: "camera", start: START });
	});

	it.each([
		"f/transcript-RM_9kFi.json",
		"f/EG_4dJacpthE27r.json",
		"f/final.mp4",
		"f/audio.m4a",
		"f/segment-0007.mp4",
		"f/timeline.json",
		"f/slate.svg",
	])("is null for %s", (key) => {
		expect(parseRecording(key)).toBeNull();
	});
});

describe("buildTimeline", () => {
	it("cuts both files at the same moment, for a call whose camera starts 16 ms later", () => {
		const timeline = buildCuts([
			buildRecording("audio", { key: AUDIO, times: buildPackets({ from: 0, to: 60 }) }),
			buildRecording("camera", {
				key: CAMERA,
				start: 16,
				times: buildPackets({ from: 0, to: 60 }),
			}),
		]);

		/** (60,000 − 16) ms × 24 = 1,439.6 → 1,440 frames. */
		expect(timeline).toEqual([
			{ camera: { key: CAMERA, from: 0 }, audio: { key: AUDIO, from: 0.016 }, frames: 1440 },
		]);
	});

	it("counts a file from its first packet, as ffmpeg does", () => {
		const timeline = buildCuts([
			buildRecording("audio", { key: AUDIO, times: buildPackets({ from: 0, to: 10 }) }),
			buildRecording("camera", { key: CAMERA, times: buildPackets({ from: 0.5, to: 10 }) }),
		]);

		/** The camera's first frame is 0.5 s in: its zero, and the audio's cut. */
		expect(timeline).toEqual([
			{ camera: { key: CAMERA, from: 0 }, audio: { key: AUDIO, from: 0.5 }, frames: 228 },
		]);
	});

	it("shows the photo through a camera-off pause", () => {
		const timeline = buildCuts([
			buildRecording("audio", { key: AUDIO, times: buildPackets({ from: 0, to: 60 }) }),
			buildRecording("camera", {
				key: CAMERA,
				times: [...buildPackets({ from: 0, to: 20 }), ...buildPackets({ from: 22, to: 60 })],
			}),
		]);

		expect(timeline).toEqual([
			{ camera: { key: CAMERA, from: 0 }, audio: { key: AUDIO, from: 0 }, frames: 480 },
			{ camera: null, audio: { key: AUDIO, from: 20 }, frames: 48 },
			{ camera: { key: CAMERA, from: 22 }, audio: { key: AUDIO, from: 22 }, frames: 912 },
		]);
	});

	it("keeps a part through a stall of up to a second", () => {
		const timeline = buildCuts([
			buildRecording("audio", { key: AUDIO, times: buildPackets({ from: 0, to: 10 }) }),
			buildRecording("camera", {
				key: CAMERA,
				times: [...buildPackets({ from: 0, to: 5 }), ...buildPackets({ from: 6, to: 10 })],
			}),
		]);

		expect(timeline.map((segment) => segment.frames)).toEqual([240]);
	});

	it("places two calls side by side, however long the candidate was away", () => {
		const timeline = buildCuts([
			buildRecording("audio", {
				key: LATER_AUDIO,
				start: THREE_DAYS_MS,
				times: buildPackets({ from: 0, to: 30 }),
			}),
			buildRecording("camera", {
				key: LATER_CAMERA,
				start: THREE_DAYS_MS,
				times: buildPackets({ from: 0, to: 30 }),
			}),
			buildRecording("audio", { key: AUDIO, times: buildPackets({ from: 0, to: 60 }) }),
			buildRecording("camera", { key: CAMERA, times: buildPackets({ from: 0, to: 60 }) }),
		]);

		expect(timeline).toEqual([
			{ camera: { key: CAMERA, from: 0 }, audio: { key: AUDIO, from: 0 }, frames: 1440 },
			{ camera: { key: LATER_CAMERA, from: 0 }, audio: { key: LATER_AUDIO, from: 0 }, frames: 720 },
		]);
	});

	it("lets the later file take over where two overlap, on either track", () => {
		const timeline = buildCuts([
			buildRecording("audio", { key: AUDIO, times: buildPackets({ from: 0, to: 60 }) }),
			buildRecording("audio", {
				key: LATER_AUDIO,
				start: 50_000,
				times: buildPackets({ from: 0, to: 60 }),
			}),
			buildRecording("camera", { key: CAMERA, times: buildPackets({ from: 0, to: 40 }) }),
			buildRecording("camera", {
				key: LATER_CAMERA,
				start: 38_000,
				times: buildPackets({ from: 0, to: 72 }),
			}),
		]);

		expect(timeline).toEqual([
			{ camera: { key: CAMERA, from: 0 }, audio: { key: AUDIO, from: 0 }, frames: 912 },
			{ camera: { key: LATER_CAMERA, from: 0 }, audio: { key: AUDIO, from: 38 }, frames: 288 },
			{
				camera: { key: LATER_CAMERA, from: 12 },
				audio: { key: LATER_AUDIO, from: 0 },
				frames: 1440,
			},
		]);
	});

	it("leaves out what has no sound, and shows the photo for what has no picture", () => {
		const timeline = buildCuts([
			buildRecording("audio", {
				key: AUDIO,
				start: 10_000,
				times: buildPackets({ from: 0, to: 10 }),
			}),
			buildRecording("camera", { key: CAMERA, times: buildPackets({ from: 0, to: 15 }) }),
			buildRecording("camera", {
				key: LATER_CAMERA,
				start: 60_000,
				times: buildPackets({ from: 0, to: 15 }),
			}),
			buildRecording("audio", {
				key: LATER_AUDIO,
				start: 90_000,
				times: buildPackets({ from: 0, to: 15 }),
			}),
		]);

		expect(timeline).toEqual([
			{ camera: { key: CAMERA, from: 10 }, audio: { key: AUDIO, from: 0 }, frames: 120 },
			{ camera: null, audio: { key: AUDIO, from: 5 }, frames: 120 },
			{ camera: null, audio: { key: LATER_AUDIO, from: 0 }, frames: 360 },
		]);
	});

	it("marks the silences within each segment, in seconds into it", () => {
		const timeline = buildTimeline([
			buildRecording("audio", {
				key: AUDIO,
				times: buildPackets({ from: 0, to: 60 }),
				silences: [{ from: 10, to: 15 }],
			}),
			buildRecording("camera", {
				key: CAMERA,
				times: [...buildPackets({ from: 0, to: 12 }), ...buildPackets({ from: 14, to: 60 })],
			}),
		]);

		expect(timeline.map((segment) => segment.muted)).toEqual([
			[{ from: 10, to: 12 }],
			[{ from: 0, to: 2 }],
			[{ from: 0, to: 1 }],
		]);
	});

	it("splits a long part into segments that add up to it", () => {
		const timeline = buildCuts([
			buildRecording("audio", { key: AUDIO, times: buildPackets({ from: 0, to: 650 }) }),
			buildRecording("camera", { key: CAMERA, times: buildPackets({ from: 0, to: 650 }) }),
		]);

		expect(timeline).toEqual([
			{ camera: { key: CAMERA, from: 0 }, audio: { key: AUDIO, from: 0 }, frames: 7200 },
			{ camera: { key: CAMERA, from: 300 }, audio: { key: AUDIO, from: 300 }, frames: 7200 },
			{ camera: { key: CAMERA, from: 600 }, audio: { key: AUDIO, from: 600 }, frames: 1200 },
		]);
		expect(timeline.reduce((sum, segment) => sum + segment.frames, 0)).toBe(650 * FPS);
	});

	it.each([
		["no recordings", []],
		["a recording with no packets", [buildRecording("audio", { key: AUDIO, times: [] })]],
		[
			"a camera with no audio",
			[buildRecording("camera", { key: CAMERA, times: buildPackets({ from: 0, to: 10 }) })],
		],
	])("is empty for %s", (_, recordings) => {
		expect(buildTimeline(recordings)).toEqual([]);
	});
});
