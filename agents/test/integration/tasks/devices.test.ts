/**
 * The candidate's microphone and camera as the agent reads them, in a real room on the local
 * LiveKit: the candidate publishes both, and LiveKit's server mutes them as their page would. Needs
 * the local stack running.
 */
import { randomUUID } from "node:crypto";
import { type Room, TrackSource } from "@livekit/rtc-node";
import { joined, muteTrack, publishDevice } from "@test/livekit";
import { afterAll, expect, it, vi } from "vitest";

import { describeDevices } from "@/tasks/devices";

/** How long a track or a mute may take to reach the agent, in ms. */
const ARRIVAL_MS = 10_000;

/** The room the call is in, fresh each run. */
const ROOM = `integration-${randomUUID()}`;

/** Rooms joined, left at the end. */
const rooms: Room[] = [];

afterAll(async () => {
	await Promise.all(rooms.map((room) => room.disconnect()));
});

it("says whether the microphone and the camera are on, as the candidate mutes each", async () => {
	const candidate = await joined(ROOM, "candidate");
	const agent = await joined(ROOM, "agent");
	rooms.push(candidate, agent);
	const microphone = await publishDevice(candidate, TrackSource.SOURCE_MICROPHONE);
	const camera = await publishDevice(candidate, TrackSource.SOURCE_CAMERA);

	/** Waits until the agent's note on the devices reads `note`. */
	const noted = (note: string) =>
		vi.waitFor(() => expect(describeDevices(agent)).toBe(note), { timeout: ARRIVAL_MS });

	await noted("Microphone: on. Camera: on.");
	await muteTrack({ name: ROOM, identity: "candidate", sid: microphone });
	await noted("Microphone: off. Camera: on.");
	await muteTrack({ name: ROOM, identity: "candidate", sid: camera });
	await noted("Microphone: off. Camera: off.");
});
