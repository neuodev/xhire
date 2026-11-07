import { RemoteTrackPublication, Room, TrackSource } from "@livekit/rtc-node";
import { made, participant } from "@test/livekit";
import { describe, expect, it } from "vitest";

import { describeDevices, isCameraOn, isMicrophoneOn } from "@/tasks/devices";

/** A track the candidate published from the source, muted or not. */
function track(source: TrackSource, muted: boolean): RemoteTrackPublication {
	return made(RemoteTrackPublication.prototype, { sid: `TR_${source}`, source, muted });
}

/** A room with a candidate publishing these tracks. */
function roomWith(tracks: RemoteTrackPublication[]): Room {
	return made(Room.prototype, {
		remoteParticipants: new Map([["candidate", participant(tracks)]]),
	});
}

describe("isMicrophoneOn and isCameraOn", () => {
	it("are on for a track published and not muted", () => {
		const room = roomWith([
			track(TrackSource.SOURCE_MICROPHONE, false),
			track(TrackSource.SOURCE_CAMERA, false),
		]);

		expect(isMicrophoneOn(room)).toBe(true);
		expect(isCameraOn(room)).toBe(true);
	});

	it("are off for a track muted, or none published", () => {
		const room = roomWith([track(TrackSource.SOURCE_MICROPHONE, true)]);

		expect(isMicrophoneOn(room)).toBe(false);
		expect(isCameraOn(room)).toBe(false);
	});
});

describe("describeDevices", () => {
	it("says both are on", () => {
		const room = roomWith([
			track(TrackSource.SOURCE_MICROPHONE, false),
			track(TrackSource.SOURCE_CAMERA, false),
		]);

		expect(describeDevices(room)).toBe("Microphone: on. Camera: on.");
	});

	it("says the microphone is off while it is muted", () => {
		const room = roomWith([
			track(TrackSource.SOURCE_MICROPHONE, true),
			track(TrackSource.SOURCE_CAMERA, false),
		]);

		expect(describeDevices(room)).toBe("Microphone: off. Camera: on.");
	});

	it("says both are off before the candidate publishes anything", () => {
		expect(describeDevices(roomWith([]))).toBe("Microphone: off. Camera: off.");
	});
});
