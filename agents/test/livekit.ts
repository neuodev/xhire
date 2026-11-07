/**
 * LiveKit's objects as a test needs them: a job, its room, the people in it and their tracks.
 * LiveKit makes these only from a native handle, so each is made on its class's prototype, with
 * the fields a test reads set as its own, ahead of the class's getters:
 *
 *   publication("TR_cam") → a RemoteTrackPublication whose sid is "TR_cam", a camera
 */
import { JobContext, type llm, voice } from "@livekit/agents";
import {
	AudioSource,
	LocalAudioTrack,
	LocalVideoTrack,
	ParticipantKind,
	RemoteParticipant,
	RemoteTrackPublication,
	Room,
	RoomEvent,
	type TextStreamHandler,
	TextStreamReader,
	TrackPublishOptions,
	TrackSource,
	VideoSource,
} from "@livekit/rtc-node";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";

import { config } from "@/config";

/** A published microphone's audio: 48 kHz mono. */
const SAMPLE_RATE = 48_000;
const CHANNELS = 1;

/** A published camera's size, in pixels: 160 × 120. */
const WIDTH = 160;
const HEIGHT = 120;

/**
 * Publishes a microphone or a camera from a real room, with no frames, as a test needs it only to be
 * there; returns its track's id.
 *   (room, SOURCE_MICROPHONE) → "TR_AMx…"
 */
export async function publishDevice(room: Room, source: TrackSource): Promise<string> {
	const track = createTrack(source);
	const published = await room.localParticipant?.publishTrack(
		track,
		new TrackPublishOptions({ source }),
	);
	if (published?.sid === undefined) throw new Error(`${source} was not published`);
	return published.sid;
}

/** A track for the source: a microphone's audio, or else a camera's video. */
function createTrack(source: TrackSource): LocalAudioTrack | LocalVideoTrack {
	if (source === TrackSource.SOURCE_MICROPHONE)
		return LocalAudioTrack.createAudioTrack("microphone", new AudioSource(SAMPLE_RATE, CHANNELS));
	return LocalVideoTrack.createVideoTrack("camera", new VideoSource(WIDTH, HEIGHT));
}

/**
 * Mutes someone's track in room `name` from LiveKit's server, as their page muting it shows to the
 * others: rtc-node cannot mute a track it publishes.
 */
export async function muteTrack({
	name,
	identity,
	sid,
}: {
	name: string;
	identity: string;
	sid: string;
}): Promise<void> {
	const livekit = config.livekit();
	const rooms = new RoomServiceClient(livekit.url, livekit.apiKey, livekit.apiSecret);
	await rooms.mutePublishedTrack(name, identity, sid, true);
}

/** An object of the class `prototype` belongs to, with `fields` as its own properties. */
export function made<T extends object>(prototype: T, fields: Record<string, unknown>): T {
	const object = Object.create(prototype);
	for (const [name, value] of Object.entries(fields))
		Object.defineProperty(object, name, { value, writable: true, enumerable: true });
	return object;
}

/** A published track, `sid` its id: a camera unless said otherwise. */
export function publication(
	sid: string | undefined,
	source = TrackSource.SOURCE_CAMERA,
): RemoteTrackPublication {
	return made(RemoteTrackPublication.prototype, { sid, source });
}

/** Someone in the room with these tracks, "candidate" by identity: a person unless said otherwise. */
export function participant(
	tracks: RemoteTrackPublication[],
	kind = ParticipantKind.STANDARD,
): RemoteParticipant {
	const trackPublications = new Map(tracks.map((track) => [`${track.sid}`, track]));
	return made(RemoteParticipant.prototype, { kind, trackPublications, identity: "candidate" });
}

/** A room's listener for a track published: the track, and who published it. */
type Published = (publication: RemoteTrackPublication, participant: RemoteParticipant) => void;

/** What a job was told to call later: on a track published, on a text stream, and on shutdown. */
export type Later = {
	published: Published[];
	streams: Map<string, TextStreamHandler>;
	shutdown: (() => Promise<void>)[];
};

/** A text stream holding `text`, as a handler reads it. */
export function textReader(text: string): TextStreamReader {
	return made(TextStreamReader.prototype, { readAll: async () => text });
}

/** What a tool is called with, for a tool that reads none of it. */
export function toolOptions(): llm.ToolOptions {
	return {
		ctx: made(voice.RunContext.prototype, {}),
		toolCallId: "call",
		abortSignal: new AbortController().signal,
	};
}

/** Joins the real room `name` on the local LiveKit as `identity`. */
export async function joined(name: string, identity: string): Promise<Room> {
	const livekit = config.livekit();
	const access = new AccessToken(livekit.apiKey, livekit.apiSecret, { identity });
	access.addGrant({ roomJoin: true, room: name, canPublish: true, canSubscribe: true });
	const room = new Room();
	await room.connect(livekit.url, await access.toJwt(), { autoSubscribe: false, dynacast: false });
	return room;
}

/** A job in a real room the agent has joined, keeping the shutdown it is told to call. */
export function jobOf(room: Room): { ctx: JobContext; shutdown: () => Promise<void> } {
	const callbacks: (() => Promise<void>)[] = [];
	const ctx = made(JobContext.prototype, {
		room,
		addShutdownCallback: (callback: () => Promise<void>) => callbacks.push(callback),
	});
	const shutdown = async () => {
		await Promise.all(callbacks.map((callback) => callback()));
	};
	return { ctx, shutdown };
}

/** A job in room `name` with these people in it, keeping what it is told to call later. */
export function job({ name, people }: { name: string | undefined; people: RemoteParticipant[] }): {
	ctx: JobContext;
	later: Later;
} {
	const later: Later = { published: [], streams: new Map(), shutdown: [] };
	const room = made(Room.prototype, {
		name,
		getSid: async () => "RM_1",
		remoteParticipants: new Map(people.map((person, i) => [`${i}`, person])),
		on: (event: RoomEvent, listener: Published) => {
			if (event === RoomEvent.TrackPublished) later.published.push(listener);
			return room;
		},
		registerTextStreamHandler: (topic: string, handler: TextStreamHandler) =>
			later.streams.set(topic, handler),
	});
	const ctx = made(JobContext.prototype, {
		room,
		addShutdownCallback: (callback: () => Promise<void>) => later.shutdown.push(callback),
	});
	return { ctx, later };
}
