import { AgentSession, log } from "@livekit/agents";
import { RemoteTrackPublication, Room, TrackSource } from "@livekit/rtc-node";
import { made, participant } from "@test/livekit";
import { expect, it, vi } from "vitest";

import { pauseWithoutCamera } from "@/tasks/pause";

/** The candidate's camera, which a test turns off and on by setting `muted`. */
function camera(muted: boolean): RemoteTrackPublication {
	return made(RemoteTrackPublication.prototype, {
		sid: "TR_cam",
		source: TrackSource.SOURCE_CAMERA,
		muted,
	});
}

/** Turns the camera off (muted) or on, as the candidate's page does; LiveKit's `muted` is a getter. */
function setMuted(track: RemoteTrackPublication, muted: boolean): void {
	Reflect.set(track, "muted", muted);
}

/**
 * A room with the candidate's camera, keeping every listener it is given, all of which re-read the
 * camera, so a test calls them all as LiveKit calls one.
 */
function roomWith(track: RemoteTrackPublication): { room: Room; changed: () => void } {
	const listeners: (() => void)[] = [];
	const room = made(Room.prototype, {
		remoteParticipants: new Map([["candidate", participant([track])]]),
		on: (_event: string, listener: () => void) => {
			listeners.push(listener);
			return room;
		},
	});
	return { room, changed: () => listeners.at(0)?.() };
}

/** A session recording what the pause does to it; its interrupt fails when `fails` is set. */
function sessionOf(fails = false) {
	const setAudioEnabled = vi.fn();
	const generateReply = vi.fn();
	const interrupt = vi.fn(() => ({
		await: fails ? Promise.reject(new Error("cannot cut")) : Promise.resolve(),
	}));
	const session = made(AgentSession.prototype, {
		input: { setAudioEnabled },
		generateReply,
		interrupt,
	});
	return { session, setAudioEnabled, generateReply, interrupt };
}

it("does nothing until the camera has been on", () => {
	const { room, changed } = roomWith(camera(true));
	const { session, setAudioEnabled } = sessionOf();

	pauseWithoutCamera(room, session);
	changed();

	expect(setAudioEnabled).not.toHaveBeenCalled();
});

it("pauses when the camera goes off, and resumes with a welcome back when it is on again", async () => {
	const track = camera(false);
	const { room, changed } = roomWith(track);
	const { session, setAudioEnabled, generateReply, interrupt } = sessionOf();

	pauseWithoutCamera(room, session);
	setMuted(track, true);
	changed();

	expect(setAudioEnabled).toHaveBeenLastCalledWith(false);
	expect(interrupt).toHaveBeenCalledOnce();

	setMuted(track, false);
	changed();

	expect(setAudioEnabled).toHaveBeenLastCalledWith(true);
	expect(generateReply).toHaveBeenCalledWith({
		instructions: expect.stringContaining("welcome them back"),
	});
});

it("logs speech it cannot cut, and stays paused", async () => {
	const track = camera(false);
	const { room, changed } = roomWith(track);
	const { session, setAudioEnabled } = sessionOf(true);
	const warn = vi.spyOn(log(), "warn");

	pauseWithoutCamera(room, session);
	setMuted(track, true);
	changed();

	await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
	expect(setAudioEnabled).toHaveBeenLastCalledWith(false);
});
