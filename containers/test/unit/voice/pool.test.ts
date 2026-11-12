/**
 * The voice agent pool: its seating rules, and its Durable Object's methods called directly, each
 * test on a pool of its own. The containers it wakes and retires extend a fake `Container`
 * (test/setup.ts, test/container.ts), as workerd's tests have no container runtime, and LiveKit's
 * API is faked through `fetch` (test/livekit.ts).
 */
import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { answerAgent } from "@test/agent";
import { readContainerByName, runtime } from "@test/container";
import { buildContainerId, newRoomId } from "@test/ids";
import { fakeLiveKit, refuseLiveKit } from "@test/livekit";
import { CALLS_PER_CONTAINER, type LiveKitRoomId, LiveKitRoomIdSchema } from "@xhire/common";
import { flatMap, keys, map, times } from "remeda";
import { describe, expect, it, vi } from "vitest";

import {
	CONTAINERS,
	chooseContainer,
	countRooms,
	findIdleContainers,
	MAX_CONTAINERS,
	releaseEndedCalls,
	type Seat,
	type SeatByRoom,
} from "@/voice/pool";

/** A minute, in ms. */
const MINUTE_MS = 60_000;

/** How long after a seat is taken or a sweep runs the next sweep comes, in ms: a minute. */
const SWEEP_MS = MINUTE_MS;

/** The time the rules' tests seat and sweep at, in ms since the epoch. */
const NOW = 1_793_972_169_000;

/** The key the pool keeps its seats under (src/voice/pool.ts, SEATS_KEY). */
const SEATS_KEY = "seats";

/** LiveKit's ListRooms, on the local stack's LiveKit, which the sweep asks. */
const LIST_ROOMS_URL = "http://localhost:7880/twirp/livekit.RoomService/ListRooms";

/** One new room seated on the container numbered `index`, taken at `taken`. */
function seatOne({ index, taken }: { index: number; taken: number }): [LiveKitRoomId, Seat] {
	return [newRoomId(), { container: buildContainerId(index), taken }];
}

/**
 * New rooms seated on containers, as many on each as `count` says, taken `minutesAgo` before `now`:
 *   { count: { 0: 2, 1: 1 } }                 → two rooms on voice-agent-0, one on voice-agent-1
 *   { count: { 0: 1 }, minutesAgo: 20 }        → one room on voice-agent-0, taken 20 minutes ago
 */
function seat({
	count,
	minutesAgo = 0,
	now = NOW,
}: {
	count: Record<number, number>;
	minutesAgo?: number;
	now?: number;
}): SeatByRoom {
	const taken = now - minutesAgo * MINUTE_MS;
	return Object.fromEntries(
		flatMap(Object.entries(count), ([index, rooms]) =>
			times(rooms, () => seatOne({ index: Number(index), taken })),
		),
	);
}

/** Every container full: CALLS_PER_CONTAINER rooms on each of MAX_CONTAINERS. */
function seatEveryContainer(): SeatByRoom {
	return Object.fromEntries(
		flatMap(CONTAINERS, (_, index) =>
			times(CALLS_PER_CONTAINER, () => seatOne({ index, taken: NOW })),
		),
	);
}

/** The one room `seatByRoom` holds, which a test seated alone. */
function readOnlyRoom(seatByRoom: SeatByRoom): LiveKitRoomId {
	const [only] = map(keys(seatByRoom), (id) => LiveKitRoomIdSchema.parse(id));
	if (only === undefined) throw new Error("expected one seated room");
	return only;
}

/** A pool of its own, so no test sees another's seats. */
function stubPool() {
	return env.VOICE_AGENT_POOL.getByName(crypto.randomUUID());
}

/** Stops the clock at the real time, so the pool's timestamps can be told: returns it. */
function freezeNow(): number {
	const now = Date.now();
	vi.setSystemTime(now);
	return now;
}

describe("CONTAINERS", () => {
	it("names every container the pool may run, from voice-agent-0", () => {
		expect(CONTAINERS).toHaveLength(MAX_CONTAINERS);
		expect(CONTAINERS.at(0)).toBe("voice-agent-0");
		expect(CONTAINERS.at(-1)).toBe(`voice-agent-${MAX_CONTAINERS - 1}`);
	});
});

describe("countRooms", () => {
	it("counts the rooms a container holds, and none for one it does not", () => {
		const seatByRoom = seat({ count: { 0: 2, 1: 1 } });
		expect(countRooms(seatByRoom, buildContainerId(0))).toBe(2);
		expect(countRooms(seatByRoom, buildContainerId(1))).toBe(1);
		expect(countRooms(seatByRoom, buildContainerId(5))).toBe(0);
	});
});

describe("chooseContainer", () => {
	it("starts the first container for the first room", () => {
		expect(chooseContainer({})).toBe("voice-agent-0");
	});

	it("packs a room into the fullest container with a seat left", () => {
		expect(chooseContainer(seat({ count: { 0: 2, 1: 1 } }))).toBe("voice-agent-0");
		expect(chooseContainer(seat({ count: { 0: 1, 1: 2 } }))).toBe("voice-agent-1");
	});

	it("skips a full container for the next fullest", () => {
		expect(chooseContainer(seat({ count: { 0: CALLS_PER_CONTAINER, 1: 1 } }))).toBe(
			"voice-agent-1",
		);
	});

	it("starts the lowest unused container once every one running is full", () => {
		expect(chooseContainer(seat({ count: { 0: CALLS_PER_CONTAINER } }))).toBe("voice-agent-1");
		const gap = seat({ count: { 0: CALLS_PER_CONTAINER, 2: CALLS_PER_CONTAINER } });
		expect(chooseContainer(gap)).toBe("voice-agent-1");
	});

	it("has no seat once every container is full", () => {
		expect(chooseContainer(seatEveryContainer())).toBeNull();
	});
});

describe("releaseEndedCalls", () => {
	it("keeps the seat of a live room, however long ago it was taken", () => {
		const seatByRoom = seat({ count: { 0: 1 }, minutesAgo: 30 });
		const liveRooms = map(keys(seatByRoom), (id) => LiveKitRoomIdSchema.parse(id));
		expect(releaseEndedCalls({ seatByRoom, liveRooms, now: NOW })).toEqual(seatByRoom);
	});

	it("keeps a seat taken in the last 15 minutes, its candidate maybe in the lobby", () => {
		const seatByRoom = seat({ count: { 0: 1 }, minutesAgo: 3 });
		expect(releaseEndedCalls({ seatByRoom, liveRooms: [], now: NOW })).toEqual(seatByRoom);
	});

	it("frees a seat whose room is gone and was taken over 15 minutes ago", () => {
		const seatByRoom = seat({ count: { 0: 1 }, minutesAgo: 20 });
		expect(releaseEndedCalls({ seatByRoom, liveRooms: [], now: NOW })).toEqual({});
	});
});

describe("findIdleContainers", () => {
	it("finds the containers that held calls and hold none now", () => {
		const before = seat({ count: { 0: 2, 1: 1 } });
		const after = seat({ count: { 0: 1 } });
		expect(findIdleContainers({ before, after })).toEqual(["voice-agent-1"]);
	});

	it("finds none while each still holds a call, or held none", () => {
		const held = seat({ count: { 0: 1 } });
		expect(findIdleContainers({ before: held, after: held })).toEqual([]);
		expect(findIdleContainers({ before: {}, after: {} })).toEqual([]);
	});
});

describe("VoiceAgentPool.assignVoiceAgent", () => {
	it("seats a new room on the first container, wakes it, and sweeps in a minute", async () => {
		const now = freezeNow();
		runtime.answer = answerAgent(0);
		const id = newRoomId();
		await runInDurableObject(stubPool(), async (pool, state) => {
			expect(await pool.assignVoiceAgent(id)).toBe("voice-agent-0");
			const seated = { [id]: { container: "voice-agent-0", taken: now } };
			expect(await state.storage.get(SEATS_KEY)).toEqual(seated);
			expect(await state.storage.getAlarm()).toBe(now + SWEEP_MS);
		});
		const woken = readContainerByName(env.VOICE_AGENTS, buildContainerId(0));
		expect(woken.status).toBe("healthy");
		expect(woken.starts.at(0)?.envVars?.VOICE_AGENT_CONTAINER).toBe("voice-agent-0");
	});

	it("packs the next room into the same container, setting its sweep once", async () => {
		const now = freezeNow();
		runtime.answer = answerAgent(0);
		await runInDurableObject(stubPool(), async (pool, state) => {
			await state.storage.setAlarm(now + SWEEP_MS / 2);
			expect(await pool.assignVoiceAgent(newRoomId())).toBe("voice-agent-0");
			expect(await pool.assignVoiceAgent(newRoomId())).toBe("voice-agent-0");
			expect(await state.storage.getAlarm()).toBe(now + SWEEP_MS / 2);
		});
	});

	it("keeps a seated room on its container, woken again, and takes its seat anew", async () => {
		const now = freezeNow();
		runtime.answer = answerAgent(0);
		const seatByRoom = seat({ count: { 1: 1 }, minutesAgo: 10, now });
		const id = readOnlyRoom(seatByRoom);
		await runInDurableObject(stubPool(), async (pool, state) => {
			await state.storage.put(SEATS_KEY, seatByRoom);
			expect(await pool.assignVoiceAgent(id)).toBe("voice-agent-1");
			const seated = { [id]: { container: "voice-agent-1", taken: now } };
			expect(await state.storage.get(SEATS_KEY)).toEqual(seated);
		});
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(1)).status).toBe("healthy");
	});

	it("throws when every container is full, seating and waking nothing", async () => {
		const full = seatEveryContainer();
		await runInDurableObject(stubPool(), async (pool, state) => {
			await state.storage.put(SEATS_KEY, full);
			await expect(pool.assignVoiceAgent(newRoomId())).rejects.toThrow(
				"Every agent container is full",
			);
			expect(await state.storage.get(SEATS_KEY)).toEqual(full);
			expect(await state.storage.getAlarm()).toBeNull();
		});
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).starts).toEqual([]);
	});
});

describe("VoiceAgentPool.alarm", () => {
	it("does nothing while no seat is held", async () => {
		const requests = fakeLiveKit([]);
		await runInDurableObject(stubPool(), async (pool, state) => {
			await pool.alarm();
			expect(await state.storage.getAlarm()).toBeNull();
		});
		expect(requests).toEqual([]);
	});

	it("keeps every seat while LiveKit cannot be asked, and sweeps again in a minute", async () => {
		const now = freezeNow();
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		refuseLiveKit();
		const seatByRoom = seat({ count: { 0: 1 }, minutesAgo: 20, now });
		await runInDurableObject(stubPool(), async (pool, state) => {
			await state.storage.put(SEATS_KEY, seatByRoom);
			await pool.alarm();
			expect(await state.storage.get(SEATS_KEY)).toEqual(seatByRoom);
			expect(await state.storage.getAlarm()).toBe(now + SWEEP_MS);
		});
		expect(log).toHaveBeenCalledWith("could not list the agents' rooms", expect.any(Error));
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).stops).toBe(0);
	});

	it("frees the seats of ended calls, retires the containers left idle, and sweeps again", async () => {
		const now = freezeNow();
		runtime.answer = answerAgent(0);
		const live = seat({ count: { 0: 1 }, minutesAgo: 30, now });
		const ended = seat({ count: { 1: 1 }, minutesAgo: 20, now });
		const lobby = seat({ count: { 2: 1 }, minutesAgo: 3, now });
		const requests = fakeLiveKit([readOnlyRoom(live)]);
		await runInDurableObject(stubPool(), async (pool, state) => {
			await state.storage.put(SEATS_KEY, { ...live, ...ended, ...lobby });
			await pool.alarm();
			expect(await state.storage.get(SEATS_KEY)).toEqual({ ...live, ...lobby });
			expect(await state.storage.getAlarm()).toBe(now + SWEEP_MS);
		});
		const rooms = [readOnlyRoom(live), readOnlyRoom(ended), readOnlyRoom(lobby)];
		expect(requests).toEqual([{ url: LIST_ROOMS_URL, names: rooms }]);
		const stops = times(
			3,
			(index) => readContainerByName(env.VOICE_AGENTS, buildContainerId(index)).stops,
		);
		expect(stops).toEqual([0, 1, 0]);
	});

	it("stops sweeping once the last seat is freed", async () => {
		runtime.answer = answerAgent(0);
		fakeLiveKit([]);
		await runInDurableObject(stubPool(), async (pool, state) => {
			await state.storage.put(
				SEATS_KEY,
				seat({ count: { 0: 1 }, minutesAgo: 20, now: Date.now() }),
			);
			await pool.alarm();
			expect(await state.storage.get(SEATS_KEY)).toEqual({});
			expect(await state.storage.getAlarm()).toBeNull();
		});
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).stops).toBe(1);
	});
});
