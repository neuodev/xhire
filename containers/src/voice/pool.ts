/**
 * The voice agent containers' pool: one Durable Object (VOICE_AGENT_POOL, named "pool") that seats
 * each call's room on a voice agent container, wakes it, and frees the seat once the call ended.
 * Being one object, it seats one room at a time, so two calls never take a container's last seat.
 *
 * A room is seated on the fullest container with a seat left, CALLS_PER_CONTAINER per container, so
 * calls pack into as few containers as they fit, and the others empty and stop:
 *
 *   voice-agent-0: 3 rooms, voice-agent-1: 1   → the next sits on voice-agent-1 (voice-agent-0 is full)
 *   voice-agent-0: 2 rooms, voice-agent-1: 1   → the next sits on voice-agent-0, the fuller
 *   voice-agent-0: 3 rooms                     → the next starts voice-agent-1
 *
 * Every minute while any seat is held (alarm), it asks LiveKit which rooms are still live and frees
 * the seats of the calls that ended: LiveKit closes a room a second after everyone leaves it
 * (web/src/server/livekit.ts). A seat whose room never went live, a candidate who left the lobby,
 * is freed after LOBBY. A container left with no call is retired (voice/container.ts), which stops it once
 * its agent runs none.
 */
import { DurableObject } from "cloudflare:workers";
import {
	CALLS_PER_CONTAINER,
	type Duration,
	hosts,
	type LiveKitRoomId,
	LiveKitRoomIdSchema,
	msOf,
	safe,
	type VoiceAgentContainerId,
	VoiceAgentContainerIdSchema,
} from "@xhire/common";
import { RoomServiceClient } from "livekit-server-sdk";
import {
	filter,
	firstBy,
	isEmpty,
	isIncludedIn,
	keys,
	length,
	map,
	pickBy,
	pipe,
	set,
	times,
	values,
} from "remeda";
import { z } from "zod";

import type { Env } from "@/types";

/** How many voice agent containers may run at once: wrangler.jsonc's max_instances for them. */
export const MAX_CONTAINERS = 20;

/** How often the pool frees the seats of closed rooms while it holds any. */
const SWEEP: Duration = "1m";

/**
 * How long a seat is held for a room that never opened: the candidate's time in the lobby, where
 * the seat is taken, before they join.
 */
const LOBBY: Duration = "15m";

/** The one key the seats are stored under, in the object's storage. */
const SEATS_KEY = "seats";

/** A room's seat: the container it is on, and when it was last taken, in ms since the epoch. */
const SeatSchema = z.strictObject({
	container: VoiceAgentContainerIdSchema,
	taken: z.int().min(0),
});

/** Every room's seat, by the room. */
const SeatByRoomSchema = z.record(LiveKitRoomIdSchema, SeatSchema);

/** A room's seat. */
export type Seat = z.infer<typeof SeatSchema>;

/** Every room's seat, by the room: { "7c1e…": { container: "voice-agent-0", taken: 1793972169000 } }. */
export type SeatByRoom = z.infer<typeof SeatByRoomSchema>;

/** Every agent container the pool may run: voice-agent-0 to voice-agent-19. */
export const CONTAINERS: VoiceAgentContainerId[] = times(MAX_CONTAINERS, (index) =>
	VoiceAgentContainerIdSchema.parse(`voice-agent-${index}`),
);

/**
 * How many rooms `container` holds:
 *   { a: voice-agent-0, b: voice-agent-0, c: voice-agent-1 }, voice-agent-0 → 2;  voice-agent-5 → 0
 */
export function countRooms(seatByRoom: SeatByRoom, container: VoiceAgentContainerId): number {
	return pipe(
		seatByRoom,
		values(),
		filter((seat) => seat.container === container),
		length(),
	);
}

/**
 * The container a new room sits on: of those with a seat left, the one holding the most rooms, so
 * calls pack into as few containers as they fit. An unused container holds none, so it comes last,
 * and of equals the first by number, so a new container is the lowest free one. Null when all
 * MAX_CONTAINERS are full:
 *   voice-agent-0: 2, voice-agent-1: 1   → voice-agent-0, the fuller
 *   voice-agent-0: 3, voice-agent-1: 1   → voice-agent-1, as voice-agent-0 is full
 *   voice-agent-0: 3               → voice-agent-1, the first unused
 *   20 containers of 3       → null
 */
export function chooseContainer(seatByRoom: SeatByRoom): VoiceAgentContainerId | null {
	const roomsIn = (container: VoiceAgentContainerId) => countRooms(seatByRoom, container);
	const withSeats = filter(CONTAINERS, (container) => roomsIn(container) < CALLS_PER_CONTAINER);
	const fullest = firstBy(withSeats, [roomsIn, "desc"]);
	if (fullest === undefined) return null;
	return fullest;
}

/**
 * Whether a seat was taken under LOBBY ago, so its candidate may still be in the lobby:
 *   taken 3 minutes ago → true;  taken 20 minutes ago → false
 */
function isInLobby(seat: Seat, now: number): boolean {
	return now - seat.taken < msOf(LOBBY);
}

/**
 * Frees the seats of the calls that ended, given the rooms LiveKit still has (`liveRooms`), and
 * returns the seats still held: a call ended when its room is gone and its candidate is no longer
 * in the lobby, as LiveKit closes a room a second after everyone leaves it:
 *   room live                         → still held
 *   room gone, taken 3 minutes ago    → still held, the candidate may be in the lobby
 *   room gone, taken 20 minutes ago   → freed
 */
export function releaseEndedCalls({
	seatByRoom,
	liveRooms,
	now,
}: {
	seatByRoom: SeatByRoom;
	liveRooms: LiveKitRoomId[];
	now: number;
}): SeatByRoom {
	return pickBy(seatByRoom, (seat, room) => isIncludedIn(room, liveRooms) || isInLobby(seat, now));
}

/**
 * The containers that held calls `before` and hold none `after`, to retire:
 *   before voice-agent-0: 2, voice-agent-1: 1; after voice-agent-0: 1 → ["voice-agent-1"]
 */
export function findIdleContainers({
	before,
	after,
}: {
	before: SeatByRoom;
	after: SeatByRoom;
}): VoiceAgentContainerId[] {
	return filter(
		CONTAINERS,
		(container) => countRooms(before, container) > 0 && countRooms(after, container) === 0,
	);
}

export class VoiceAgentPool extends DurableObject<Env> {
	/** Every room's seat, as stored; none before the first room is seated. */
	private async readSeats(): Promise<SeatByRoom> {
		const stored = await this.ctx.storage.get(SEATS_KEY);
		if (stored === undefined) return {};
		return SeatByRoomSchema.parse(stored);
	}

	/** Keeps every room's seat. */
	private async writeSeats(seatByRoom: SeatByRoom): Promise<void> {
		await this.ctx.storage.put(SEATS_KEY, seatByRoom);
	}

	/** Sweeps in a minute, unless a sweep is already set. */
	private async scheduleSweep(): Promise<void> {
		const alarm = await this.ctx.storage.getAlarm();
		if (alarm === null) await this.ctx.storage.setAlarm(Date.now() + msOf(SWEEP));
	}

	/**
	 * Assigns `room` an agent container (chooseContainer), wakes it, and returns its id once its
	 * agent is registered with LiveKit, for the call's dispatch to name. A room already assigned keeps
	 * its container, woken again in case it stopped, and its seat is taken anew, so a candidate back
	 * in the lobby holds it for another LOBBY. Throws when every container is full, or the one woken
	 * did not register.
	 *   assignVoiceAgent("7c1e…") → "voice-agent-0"
	 */
	async assignVoiceAgent(room: LiveKitRoomId): Promise<VoiceAgentContainerId> {
		const container = await this.ctx.blockConcurrencyWhile(() => this.takeSeat(room));
		if (container === null) throw new Error("Every agent container is full");
		await this.env.VOICE_AGENTS.getByName(container).wake(container);
		return container;
	}

	/**
	 * Takes `room`'s seat (its own, or chooseContainer's) and keeps it, with no other call to the
	 * pool running meanwhile (assignVoiceAgent's blockConcurrencyWhile): reading the seats, choosing
	 * and writing them back is one step, so two rooms arriving together never both take a container's
	 * last seat. Waking the container stays outside it, so a cold start never holds other rooms up.
	 * Null when every container is full: it never throws, as a throw inside blockConcurrencyWhile
	 * resets the whole object, failing every other room's call in flight.
	 *   voice-agent-0 holding 2, two rooms at once → one takes voice-agent-0, the other voice-agent-1
	 */
	private async takeSeat(room: LiveKitRoomId): Promise<VoiceAgentContainerId | null> {
		const seatByRoom = await this.readSeats();
		const seated = seatByRoom[room];
		const container = seated === undefined ? chooseContainer(seatByRoom) : seated.container;
		if (container === null) return null;
		await this.writeSeats(set(seatByRoom, room, { container, taken: Date.now() }));
		await this.scheduleSweep();
		return container;
	}

	/**
	 * Which of `rooms` LiveKit still has; a room everyone left is gone a second after:
	 *   ["7c1e…", "9a2b…"] → ["7c1e…"], once 9a2b…'s call ended
	 */
	private async listLiveRooms(rooms: LiveKitRoomId[]): Promise<LiveKitRoomId[]> {
		const livekit = new RoomServiceClient(
			hosts().livekit,
			this.env.LIVEKIT_API_KEY,
			this.env.LIVEKIT_API_SECRET,
		);
		const listed = await livekit.listRooms(rooms);
		return map(listed, (room) => LiveKitRoomIdSchema.parse(room.name));
	}

	/**
	 * The sweep: frees the seats of the calls that ended (releaseEndedCalls), retires the containers
	 * left with no call, and sweeps again in a minute while any seat is held. When LiveKit cannot be
	 * asked, every seat stays held until the next sweep.
	 */
	override async alarm(): Promise<void> {
		const seatByRoom = await this.readSeats();
		if (isEmpty(seatByRoom)) return;
		const liveRooms = await safe(this.listLiveRooms(keys(seatByRoom)));
		if (liveRooms.errored()) {
			console.error("could not list the agents' rooms", liveRooms.error());
			return this.scheduleSweep();
		}
		const heldSeatByRoom = releaseEndedCalls({
			seatByRoom,
			liveRooms: liveRooms.unwrap(),
			now: Date.now(),
		});
		await this.writeSeats(heldSeatByRoom);
		const idle = findIdleContainers({ before: seatByRoom, after: heldSeatByRoom });
		await Promise.all(
			map(idle, (container) => this.env.VOICE_AGENTS.getByName(container).retire()),
		);
		if (!isEmpty(heldSeatByRoom)) await this.scheduleSweep();
	}
}
