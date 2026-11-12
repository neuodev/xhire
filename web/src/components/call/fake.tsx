"use client";

/**
 * A call for Storybook, with no LiveKit server: the room (room.tsx) reads the live call from plain
 * values (FakeCall) instead of LiveKit (live.tsx, LiveKitCall), and its data from a LiveKit Room that
 * never connects, which a story drives by emitting on it what the agent would send (emitData) and the
 * recording's status. Its buttons work: the mic and the camera turn off and on, and the mic can be
 * made to fail as a broken one does, which opens its help.
 *
 *   const [room] = useState(() => new Room());
 *   <FakeCall room={room} agent="speaking" level={fakeLoudness} lines={[…]}>
 *     <Room … />
 *   </FakeCall>
 */

import { RoomContext } from "@livekit/components-react";
import { ConnectionQuality, ConnectionState, type Room, RoomEvent } from "livekit-client";
import { createContext, type ReactNode, use, useEffect, useMemo, useState } from "react";

import {
	type AgentState,
	type CandidateLive,
	type Line,
	LiveProvider,
	type VideoProps,
} from "@/components/call/live";

/** The agent's voice's loudness, 0 to 1: still, or moving with the ms since the call opened. */
export type Level = number | ((ms: number) => number);

/** How often a moving level is read again, in ms: as often as LiveKit measures a real voice. */
const LEVEL_STEP_MS = 50;

/** The agent's states in which it is in the room and ready, with its voice in it too. */
const JOINED_STATES: readonly AgentState[] = ["listening", "thinking", "speaking"];

/** No speech yet: one array, so a story without lines never redraws its captions for nothing. */
const NO_LINES: Line[] = [];

/** The candidate's webcam, for the camera's video; null to show their photo instead. */
const WebcamContext = createContext<MediaStream | null>(null);

/** Writes a message as the bytes LiveKit carries it in. */
const encoder = new TextEncoder();

/**
 * The live call as the values a story gives it, around `children` (the room): the agent's state
 * (`agent`) and voice (`level`), what was said (`lines`), whether the candidate is heard
 * (`speaking`), whether their mic and camera start on, the `webcam` their camera shows (their photo
 * without one), their connection's `quality`, whether the call is `recording`, and what turning the
 * mic on or off fails with (`failure`; null when it works). `room` is the Room the room's data comes
 * from, never connected, which the story emits on.
 */
export function FakeCall({
	room,
	agent = "listening",
	level = 0,
	lines = NO_LINES,
	speaking = false,
	microphone = true,
	camera = true,
	webcam = null,
	quality = ConnectionQuality.Excellent,
	recording = true,
	failure = null,
	children,
}: {
	room: Room;
	agent?: AgentState;
	level?: Level;
	lines?: Line[];
	speaking?: boolean;
	microphone?: boolean;
	camera?: boolean;
	webcam?: MediaStream | null;
	quality?: ConnectionQuality;
	recording?: boolean;
	failure?: Error | null;
	children: ReactNode;
}) {
	const loudness = useLoudness(level);
	const candidate = useFakeCandidate({ speaking, microphone, camera, failure });

	/** The agent: in the room, its voice too, once it listens, thinks or speaks. */
	const agentLive = useMemo(() => {
		const joined = JOINED_STATES.includes(agent);
		return { state: agent, joined, voice: joined };
	}, [agent]);

	/** A connection that holds, rated `quality`. */
	const connection = useMemo(
		() => ({ state: ConnectionState.Connected, open: true, quality }),
		[quality],
	);

	/**
	 * The recording's status, as LiveKit tells the room: emitted once the room's badge listens,
	 * as a parent's effect runs after its children's, and again each time it changes.
	 */
	useEffect(() => {
		room.emit(RoomEvent.RecordingStatusChanged, recording);
	}, [room, recording]);

	return (
		<RoomContext value={room}>
			<WebcamContext value={webcam}>
				<LiveProvider live={{ agent: agentLive, level: loudness, candidate, connection, lines }}>
					{children}
				</LiveProvider>
			</WebcamContext>
		</RoomContext>
	);
}

/**
 * The candidate, whose mic and camera start as given and turn off and on as their buttons and the
 * call ask. Toggling the mic fails with `failure` when there is one, as a broken mic does.
 */
function useFakeCandidate({
	speaking,
	microphone,
	camera,
	failure,
}: {
	speaking: boolean;
	microphone: boolean;
	camera: boolean;
	failure: Error | null;
}): CandidateLive {
	const [microphoneOn, setMicrophoneOn] = useState(microphone);
	const [cameraOn, setCameraOn] = useState(camera);

	/** The mic, which has no track: there is nothing to record in a story. */
	const microphoneLive = useMemo(
		() => ({
			on: microphoneOn,
			pending: false,
			toggle: async () => {
				if (failure !== null) throw failure;
				setMicrophoneOn((on) => !on);
			},
			enable: async () => setMicrophoneOn(true),
			track: undefined,
		}),
		[microphoneOn, failure],
	);

	/** The camera, showing the story's webcam (FakeVideo). */
	const cameraLive = useMemo(
		() => ({
			on: cameraOn,
			pending: false,
			toggle: async () => setCameraOn((on) => !on),
			enable: async () => setCameraOn(true),
			Video: FakeVideo,
		}),
		[cameraOn],
	);

	return useMemo(
		() => ({ speaking, microphone: microphoneLive, camera: cameraLive }),
		[speaking, microphoneLive, cameraLive],
	);
}

/**
 * The agent's loudness now: `level` itself, or, for one that moves, read again every LEVEL_STEP_MS
 * with the ms since the call opened: fakeLoudness at 1,250 ms → its loudness then.
 */
function useLoudness(level: Level): number {
	const [elapsed, setElapsed] = useState(0);
	const moving = typeof level === "function";

	/** Moves the clock on while the level moves. */
	useEffect(() => {
		if (!moving) return;
		const started = performance.now();
		const timer = setInterval(() => setElapsed(performance.now() - started), LEVEL_STEP_MS);
		return () => clearInterval(timer);
	}, [moving]);

	if (typeof level === "function") return level(elapsed);
	return level;
}

/** The candidate's camera: the story's webcam, or `fallback` (their photo) without one. */
function FakeVideo({ className, fallback }: VideoProps) {
	const webcam = use(WebcamContext);
	if (webcam === null) return fallback;
	return <Webcam stream={webcam} className={className} />;
}

/** A webcam's stream, playing in a video, muted, as the call never plays the candidate back. */
function Webcam({ stream, className }: { stream: MediaStream; className: string }) {
	const [video, setVideo] = useState<HTMLVideoElement | null>(null);

	/** Plays the stream in the video while both are there. */
	useEffect(() => {
		if (video === null) return;
		video.srcObject = stream;
		return () => {
			video.srcObject = null;
		};
	}, [video, stream]);

	return <video ref={setVideo} autoPlay muted playsInline className={className} />;
}

/**
 * Emits on `room` a message as the agent publishes it on `topic`: JSON, as the room's data hooks
 * read it (hooks/data.ts).
 *
 *   emitData(room, HIGHLIGHT_TOPIC, { path: "src/limiter.ts", start: 6, end: 10 })
 */
export function emitData(room: Room, topic: string, message: unknown): void {
	room.emit(
		RoomEvent.DataReceived,
		encoder.encode(JSON.stringify(message)),
		undefined,
		undefined,
		topic,
	);
}

/** How long a made-up syllable lasts, in ms. */
const SYLLABLE_MS = 200;

/** How many syllables a made-up phrase runs before its pause. */
const SYLLABLES_PER_PHRASE = 12;

/** How many syllables a pause lasts: 2 × 200 = 400 ms. */
const SYLLABLES_PER_PAUSE = 2;

/** How far the syllables' strengths step apart, in radians of a sine, so no two in a row match. */
const STRENGTH_STEP = 1.7;

/** The quietest a syllable is, 0 to 1; the loudest is 1. */
const QUIETEST = 0.45;

/**
 * A made-up voice's loudness `ms` into the call, 0 to 1, as a story has no voice to measure:
 * syllables of changing strength, 12 to a phrase, then a 400 ms pause. Each syllable rises and
 * falls on half a sine, at a strength between QUIETEST and 1:
 *   100 ms → syllable 0, halfway → strength 0.45 × 1 = 0.45 (sin 0 = 0, so the quietest)
 *   2,500 ms → syllable 12, in the pause → 0
 */
export function fakeLoudness(ms: number): number {
	const syllable = Math.floor(ms / SYLLABLE_MS);
	const place = syllable % (SYLLABLES_PER_PHRASE + SYLLABLES_PER_PAUSE);
	if (place >= SYLLABLES_PER_PHRASE) return 0;
	const within = (ms % SYLLABLE_MS) / SYLLABLE_MS;
	const strength = QUIETEST + (1 - QUIETEST) * Math.abs(Math.sin(syllable * STRENGTH_STEP));
	return strength * Math.sin(within * Math.PI);
}
