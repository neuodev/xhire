"use client";

/**
 * What the call's room reads of the live call, as one interface of our own (CallLive): the agent,
 * its voice's loudness, the candidate's devices, the connection and the transcript. In a call it
 * comes from LiveKit (LiveKitCall); in Storybook from plain values (fake.tsx, FakeCall), so the room
 * can be looked at in each of its states with no LiveKit server. What only listens to the room's
 * own events (the agent's data topics, the recording's status) reads LiveKit's Room instead
 * (useRoomContext), which both provide: an unconnected Room is an event emitter a story can drive.
 *
 * Each part sits in a context of its own, read by its name (useLive("agent")), so a component is
 * redrawn only when the part it reads changes: the agent's loudness changes some 30 times a second
 * while it speaks, and only the agent's disc reads it.
 */

import {
	type ReceivedMessage,
	RoomAudioRenderer,
	useAgent,
	useConnectionQualityIndicator,
	useConnectionState,
	useIsSpeaking,
	useLocalParticipant,
	useSessionContext,
	useSessionMessages,
	useTrackToggle,
	useTrackVolume,
	VideoTrack,
} from "@livekit/components-react";
import { type ConnectionQuality, type ConnectionState, Track } from "livekit-client";
import {
	type ComponentType,
	type Context,
	createContext,
	type ReactNode,
	use,
	useCallback,
	useMemo,
} from "react";

/**
 * The agent's state, as LiveKit's agents report it: `connecting` until it is in the room, then
 * `listening`, `thinking` and `speaking` as it works, and `failed` when it never joined, or once
 * it left.
 */
export type AgentState =
	| "disconnected"
	| "connecting"
	| "pre-connect-buffering"
	| "failed"
	| "initializing"
	| "idle"
	| "listening"
	| "thinking"
	| "speaking";

/** The agent, as the call sees it. */
export type AgentLive = {
	/** What it is doing (AgentState). */
	state: AgentState;
	/** Whether it is in the room and ready: listening, thinking or speaking. */
	joined: boolean;
	/** Whether its voice is in the room: until it is, its disc says it is connecting. */
	voice: boolean;
};

/**
 * A device of the candidate's in the call, the mic or the camera: whether it is on, whether a
 * toggle is under way, and the two ways to change it. `toggle` turns it off when on and on when
 * off, failing with the device's error (a mic unplugged: NotFoundError); `enable` turns it on, as
 * the call does by itself once the problem that stopped it clears.
 */
export type Device = {
	on: boolean;
	pending: boolean;
	toggle: () => Promise<void>;
	enable: () => Promise<void>;
};

/** What the candidate's video is drawn with: its classes, and what shows while it has no video. */
export type VideoProps = { className: string; fallback: ReactNode };

/** The candidate, as the call sees them. */
export type CandidateLive = {
	/** Whether LiveKit hears them speak; their mic may be off all the same. */
	speaking: boolean;
	/** Their mic, and its track as the call publishes it, which a development command records. */
	microphone: Device & { track: MediaStreamTrack | undefined };
	/** Their camera, and the video it draws in the call, or `fallback` until it has one. */
	camera: Device & { Video: ComponentType<VideoProps> };
};

/** The candidate's connection to the room. */
export type ConnectionLive = {
	/** The room's state: connected, connecting, reconnecting… */
	state: ConnectionState;
	/** Whether the call counts as connected: connected, or reconnecting after a blip. */
	open: boolean;
	/** How good the connection is, as LiveKit rates it: excellent, good, poor, lost, unknown. */
	quality: ConnectionQuality;
};

/**
 * A line of the call's speech, from either side, as the transcript has it:
 *   { speaker: "agent", text: "[warmly] Tell me about your last role." }
 */
export type Line = { speaker: "agent" | "candidate"; text: string };

/** Everything the room reads of the live call, by part. */
export type CallLive = {
	agent: AgentLive;
	/** The agent's voice's loudness, 0 (silent) to 1. */
	level: number;
	candidate: CandidateLive;
	connection: ConnectionLive;
	/** The call's speech so far, oldest first. */
	lines: Line[];
};

/** A part of the call (CallLive), by its name. */
type Part = keyof CallLive;

const AgentContext = createContext<AgentLive | null>(null);
const LevelContext = createContext<number | null>(null);
const CandidateContext = createContext<CandidateLive | null>(null);
const ConnectionContext = createContext<ConnectionLive | null>(null);
const LinesContext = createContext<Line[] | null>(null);

/** Each part's context, by the part: null outside a call. */
const CONTEXT_BY_PART: { [Name in Part]: Context<CallLive[Name] | null> } = {
	agent: AgentContext,
	level: LevelContext,
	candidate: CandidateContext,
	connection: ConnectionContext,
	lines: LinesContext,
};

/**
 * One part of the live call, by its name; the component reading it is redrawn when it changes.
 * Throws outside a call (LiveKitCall, or a story's FakeCall).
 *
 *   useLive("agent").state  → "listening"
 *   useLive("level")        → 0.42
 */
export function useLive<Name extends Part>(part: Name): CallLive[Name] {
	const value = use(CONTEXT_BY_PART[part]);
	if (value === null) throw new Error(`useLive("${part}") must be inside LiveKitCall or FakeCall`);
	return value;
}

/**
 * Hands the room each part of `live`, each in its own context. Whoever builds `live` keeps each
 * part the same object until it changes, so a change to one redraws only who reads it.
 */
export function LiveProvider({ live, children }: { live: CallLive; children: ReactNode }) {
	return (
		<AgentContext value={live.agent}>
			<LevelContext value={live.level}>
				<CandidateContext value={live.candidate}>
					<ConnectionContext value={live.connection}>
						<LinesContext value={live.lines}>{children}</LinesContext>
					</ConnectionContext>
				</CandidateContext>
			</LevelContext>
		</AgentContext>
	);
}

/**
 * The live call from LiveKit, for the room inside it, and the agent's voice played: read from the
 * session (SessionProvider, call.tsx) by LiveKit's own hooks, as each component of the room once
 * read them itself.
 */
export function LiveKitCall({ children }: { children: ReactNode }) {
	const live: CallLive = {
		...useLiveKitAgent(),
		candidate: useLiveKitCandidate(),
		connection: useLiveKitConnection(),
		lines: useLiveKitLines(),
	};
	return (
		<LiveProvider live={live}>
			{children}
			<RoomAudioRenderer />
		</LiveProvider>
	);
}

/** The agent and its voice's loudness, from the session: one hook, as both read its voice. */
function useLiveKitAgent(): Pick<CallLive, "agent" | "level"> {
	const agent = useAgent();
	const level = useTrackVolume(agent.microphoneTrack);
	const voice = agent.microphoneTrack !== undefined;
	const live = useMemo(
		() => ({ state: agent.state, joined: agent.isConnected, voice }),
		[agent.state, agent.isConnected, voice],
	);
	return { agent: live, level };
}

/** The candidate: whether they are heard, and their mic and camera. */
function useLiveKitCandidate(): CandidateLive {
	const participant = useLocalParticipant();
	const local = participant.localParticipant;
	const speaking = useIsSpeaking(local);
	const microphoneToggle = useTrackToggle({ source: Track.Source.Microphone });
	const cameraToggle = useTrackToggle({ source: Track.Source.Camera });
	const enableMicrophone = useCallback(async () => {
		await local.setMicrophoneEnabled(true);
	}, [local]);
	const enableCamera = useCallback(async () => {
		await local.setCameraEnabled(true);
	}, [local]);
	const track = participant.microphoneTrack?.track?.mediaStreamTrack;

	/** The mic, the same object until one of its fields changes. */
	const microphone = useMemo(
		() => ({
			on: participant.isMicrophoneEnabled,
			pending: microphoneToggle.pending,
			toggle: async () => {
				await microphoneToggle.toggle();
			},
			enable: enableMicrophone,
			track,
		}),
		[
			participant.isMicrophoneEnabled,
			microphoneToggle.pending,
			microphoneToggle.toggle,
			enableMicrophone,
			track,
		],
	);

	/** The camera, the same object until one of its fields changes. */
	const camera = useMemo(
		() => ({
			on: participant.isCameraEnabled,
			pending: cameraToggle.pending,
			toggle: async () => {
				await cameraToggle.toggle();
			},
			enable: enableCamera,
			Video: LiveKitVideo,
		}),
		[participant.isCameraEnabled, cameraToggle.pending, cameraToggle.toggle, enableCamera],
	);

	return useMemo(() => ({ speaking, microphone, camera }), [speaking, microphone, camera]);
}

/** The candidate's camera as the session publishes it, or `fallback` until it does. */
function LiveKitVideo({ className, fallback }: VideoProps) {
	const cameraTrack = useSessionContext().local.cameraTrack;
	if (cameraTrack === undefined) return fallback;
	return <VideoTrack trackRef={cameraTrack} className={className} />;
}

/** The connection: the room's state, whether the session counts it connected, and its quality. */
function useLiveKitConnection(): ConnectionLive {
	const session = useSessionContext();
	const state = useConnectionState(session.room);
	const participant = useLocalParticipant().localParticipant;
	const quality = useConnectionQualityIndicator({ participant }).quality;
	const open = session.isConnected;
	return useMemo(() => ({ state, open, quality }), [state, open, quality]);
}

/** A message of the session that is speech, not chat. */
type Speech = Extract<ReceivedMessage, { type: "userTranscript" | "agentTranscript" }>;

/** Whether a message of the session is speech. */
function isSpeech(message: ReceivedMessage): message is Speech {
	return message.type === "userTranscript" || message.type === "agentTranscript";
}

/**
 * A line of speech as the room reads it:
 *   { type: "agentTranscript", message: "Hello." } → { speaker: "agent", text: "Hello." }
 *   { type: "userTranscript", message: "Hi." }     → { speaker: "candidate", text: "Hi." }
 */
function readLine(speech: Speech): Line {
	if (speech.type === "agentTranscript") return { speaker: "agent", text: speech.message };
	return { speaker: "candidate", text: speech.message };
}

/** The call's speech so far, from the session's transcriptions; chat is left out. */
function useLiveKitLines(): Line[] {
	const messages = useSessionMessages().messages;
	return useMemo(() => messages.filter(isSpeech).map(readLine), [messages]);
}
