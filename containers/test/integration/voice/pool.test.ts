/**
 * The voice agent pool, as web seats calls through the VoiceAgentSeats entrypoint and its sweep
 * runs from its alarm (`runDurableObjectAlarm`). The containers it wakes and retires extend a fake
 * `Container` (test/setup.ts, test/container.ts), as workerd's tests have no container runtime, and
 * LiveKit's API is faked through `fetch` (test/livekit.ts).
 */
import { runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { answerAgent } from "@test/agent";
import { readContainerByName, runtime } from "@test/container";
import { buildContainerId, newRoomId } from "@test/ids";
import { fakeLiveKit, refuseLiveKit } from "@test/livekit";
import { buildRequest } from "@test/request";
import {
	CALLS_PER_CONTAINER,
	type LiveKitRoomId,
	VOICE_AGENT_ASSIGN_PATH,
	VoiceAgentAnswerSchema,
	type VoiceAgentContainerId,
} from "@xhire/common";
import { countBy, times, values } from "remeda";
import { describe, expect, it, vi } from "vitest";

import { MAX_CONTAINERS } from "@/voice/pool";

/** A minute, in ms. */
const MINUTE_MS = 60_000;

/** Past a candidate's time in the lobby (15 minutes), in ms: 20 minutes. */
const PAST_LOBBY_MS = 20 * MINUTE_MS;

/** The one pool web seats calls from (src/voice/seats.ts). */
function stubPool() {
	return env.VOICE_AGENT_POOL.getByName("pool");
}

/** Web asking for a voice agent for the call in `id`: the entrypoint's answer. */
function assignAgent(id: LiveKitRoomId): Promise<Response> {
	const body = JSON.stringify({ room: id });
	return exports.VoiceAgentSeats.fetch(buildRequest({ path: VOICE_AGENT_ASSIGN_PATH, body }));
}

/** Seats the call in `id` and returns the container it was seated on, as web reads the answer. */
async function seatCall(id: LiveKitRoomId): Promise<VoiceAgentContainerId> {
	const response = await assignAgent(id);
	return VoiceAgentAnswerSchema.parse(await response.json()).container;
}

/** When the pool sweeps next, in ms since the epoch, or null when it does not. */
function readSweep(): Promise<number | null> {
	return runInDurableObject(stubPool(), (_pool, state) => state.storage.getAlarm());
}

describe("seating calls", () => {
	it("packs calls into one container until it is full, then starts the next", async () => {
		runtime.answer = answerAgent(0);
		const rooms = times(CALLS_PER_CONTAINER + 1, () => newRoomId());
		const seated = [];
		for (const id of rooms) seated.push(await seatCall(id));
		const expected = [...times(CALLS_PER_CONTAINER, () => "voice-agent-0"), "voice-agent-1"];
		expect(seated).toEqual(expected);
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).starts).toHaveLength(1);
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(1)).starts).toHaveLength(1);
	});

	it("keeps a call back in the lobby on its container, waking it again if it stopped", async () => {
		runtime.answer = answerAgent(0);
		const id = newRoomId();
		await seatCall(id);
		readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).status = "stopped";
		await seatCall(newRoomId());
		expect(await seatCall(id)).toBe("voice-agent-0");
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).starts).toHaveLength(2);
	});

	/**
	 * Every seat taken at once: taking a seat runs alone (blockConcurrencyWhile), so however many
	 * rooms arrive together, no container holds more than CALLS_PER_CONTAINER, and once all are full
	 * the next call fails.
	 *   60 rooms at once → 20 containers of 3;  the 61st → "Every agent container is full"
	 */
	it("never seats a container past its calls, however many arrive at once", async () => {
		runtime.answer = answerAgent(0);
		const rooms = times(MAX_CONTAINERS * CALLS_PER_CONTAINER, () => newRoomId());
		const seated = await Promise.all(rooms.map((id) => seatCall(id)));
		const countByContainer = countBy(seated, (id) => id);
		expect(values(countByContainer)).toEqual(times(MAX_CONTAINERS, () => CALLS_PER_CONTAINER));
		await expect(assignAgent(newRoomId())).rejects.toThrow("Every agent container is full");
	});
});

describe("the pool's sweep", () => {
	it("is set a minute after the first call is seated", async () => {
		runtime.answer = answerAgent(0);
		const now = Date.now();
		vi.setSystemTime(now);
		await seatCall(newRoomId());
		expect(await readSweep()).toBe(now + MINUTE_MS);
	});

	it("does nothing on a pool holding no seat", async () => {
		const requests = fakeLiveKit([]);
		await runInDurableObject(stubPool(), (pool) => pool.alarm());
		expect(requests).toEqual([]);
		expect(await readSweep()).toBeNull();
	});

	it("keeps every seat while LiveKit cannot be asked, and sweeps again", async () => {
		const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
		runtime.answer = answerAgent(0);
		const id = newRoomId();
		await seatCall(id);
		vi.setSystemTime(Date.now() + PAST_LOBBY_MS);
		refuseLiveKit();
		expect(await runDurableObjectAlarm(stubPool())).toBe(true);
		expect(log).toHaveBeenCalledWith("could not list the agents' rooms", expect.any(Error));
		expect(await readSweep()).toBe(Date.now() + MINUTE_MS);
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).stops).toBe(0);
	});

	it("frees ended calls past the lobby, retires the containers left idle, and sweeps again", async () => {
		runtime.answer = answerAgent(0);
		const filled = times(CALLS_PER_CONTAINER, () => newRoomId());
		for (const id of filled) await seatCall(id);
		const ended = newRoomId();
		await seatCall(ended);
		vi.setSystemTime(Date.now() + PAST_LOBBY_MS);
		const requests = fakeLiveKit(filled);
		await runDurableObjectAlarm(stubPool());
		expect(requests.at(0)?.names).toEqual([...filled, ended]);
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).status).toBe("healthy");
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(1)).status).toBe("stopped");
		expect(await readSweep()).toBe(Date.now() + MINUTE_MS);
		expect(await seatCall(newRoomId())).toBe("voice-agent-1");
	});

	it("leaves a container running a call it lost its seat for, and stops sweeping once none is held", async () => {
		runtime.answer = answerAgent(1);
		await seatCall(newRoomId());
		vi.setSystemTime(Date.now() + PAST_LOBBY_MS);
		fakeLiveKit([]);
		await runDurableObjectAlarm(stubPool());
		expect(readContainerByName(env.VOICE_AGENTS, buildContainerId(0)).status).toBe("healthy");
		expect(await readSweep()).toBeNull();
	});
});
