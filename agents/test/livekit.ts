/**
 * LiveKit's objects as a test needs them: a job, its room, the people in it and their tracks.
 * LiveKit makes these only from a native handle, so each is made on its class's prototype, with
 * the fields a test reads set as its own, ahead of the class's getters:
 *
 *   publication("TR_cam") → a RemoteTrackPublication whose sid is "TR_cam", a camera
 */
import { JobContext } from "@livekit/agents";
import {
	ParticipantKind,
	RemoteParticipant,
	RemoteTrackPublication,
	Room,
	RoomEvent,
	TrackSource,
} from "@livekit/rtc-node";

/** An object of the class `prototype` belongs to, with `fields` as its own properties. */
function made<T extends object>(prototype: T, fields: Record<string, unknown>): T {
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

/** Someone in the room with these tracks: a person unless said otherwise. */
export function participant(
	tracks: RemoteTrackPublication[],
	kind = ParticipantKind.STANDARD,
): RemoteParticipant {
	const trackPublications = new Map(tracks.map((track) => [`${track.sid}`, track]));
	return made(RemoteParticipant.prototype, { kind, trackPublications });
}

/** A room's listener for a track published: the track, and who published it. */
type Published = (publication: RemoteTrackPublication, participant: RemoteParticipant) => void;

/** What a job was told to call later: on a track published, and on shutdown. */
export type Later = { published: Published[]; shutdown: (() => Promise<void>)[] };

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
	const later: Later = { published: [], shutdown: [] };
	const room = made(Room.prototype, {
		name,
		remoteParticipants: new Map(people.map((person, i) => [`${i}`, person])),
		on: (event: RoomEvent, listener: Published) => {
			if (event === RoomEvent.TrackPublished) later.published.push(listener);
			return room;
		},
	});
	const ctx = made(JobContext.prototype, {
		room,
		addShutdownCallback: (callback: () => Promise<void>) => later.shutdown.push(callback),
	});
	return { ctx, later };
}
