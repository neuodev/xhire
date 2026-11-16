/**
 * The candidate's microphone and camera through a technical interview, on the local LiveKit and a
 * real D1 file: the note before each reply says whether each is on, and the agent never replies
 * because of it. LiveKit's server mutes the candidate's tracks as their page would. Needs the local
 * stack running.
 */
import { randomUUID } from "node:crypto";
import { AgentSession } from "@livekit/agents";
import { type Room, TrackSource } from "@livekit/rtc-node";
import { migratedFile, seededInterview } from "@test/db";
import { jobOf, joined, made, muteTrack, publishDevice } from "@test/livekit";
import { DEFAULT_SETUP } from "@xhire/common";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

import { technical } from "@/tasks/technical";

/** The database every test here shares, as database.ts plugs in one per process. */
const FILE = migratedFile();

/** How long a track or a mute may take to reach the agent, in ms. */
const ARRIVAL_MS = 10_000;

/** The room the interview is in, fresh each run. */
const ROOM = `e2e-${randomUUID()}`;

/** Rooms joined, left at the end. */
const rooms: Room[] = [];

beforeEach(() => {
	vi.stubEnv("D1_FILE", FILE);
});

afterAll(async () => {
	await Promise.all(rooms.map((room) => room.disconnect()));
});

it("notes the microphone and the camera as the candidate mutes each, never replying for it", async () => {
	const candidate = await joined(ROOM, "candidate");
	const agent = await joined(ROOM, "agent");
	rooms.push(candidate, agent);
	const microphone = await publishDevice(candidate, TrackSource.SOURCE_MICROPHONE);
	const camera = await publishDevice(candidate, TrackSource.SOURCE_CAMERA);
	const seeded = seededInterview(FILE);
	const plan = await technical.prepare(jobOf(agent).ctx, {
		task: "technical-interview",
		deployment: "main",
		applicationId: seeded.applicationId,
		interviewId: seeded.interviewId,
		locale: "en",
		voice: DEFAULT_SETUP,
		container: null,
		candidate: { name: "Galal" },
	});

	/** Waits until the note before the next reply is `devices`, then the code, none written yet. */
	const noted = (devices: string) =>
		vi.waitFor(
			() =>
				expect(plan.readContext?.()).toBe(
					`${devices}\n\nThe candidate has not written any code yet.`,
				),
			{ timeout: ARRIVAL_MS },
		);

	await noted("Microphone: on. Camera: on.");

	/** The session, as the camera's pause uses it; a reply asked for would show in generateReply. */
	const generateReply = vi.fn();
	const setAudioEnabled = vi.fn();
	const interrupt = vi.fn(() => ({ await: Promise.resolve() }));
	plan.onStart?.(
		made(AgentSession.prototype, { generateReply, interrupt, input: { setAudioEnabled } }),
	);

	await muteTrack({ name: ROOM, identity: "candidate", sid: microphone });
	await noted("Microphone: off. Camera: on.");
	expect(generateReply).not.toHaveBeenCalled();

	await muteTrack({ name: ROOM, identity: "candidate", sid: camera });
	await noted("Microphone: off. Camera: off.");
	expect(setAudioEnabled).toHaveBeenCalledWith(false);
});
