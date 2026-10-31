"use client";

/**
 * The lobby's camera and microphone: opened for the preview and its checks, then handed to the
 * call at Join, so the devices open only once.
 */

import { safePromise } from "@xhire/common";
import {
	type AudioCaptureOptions,
	createLocalTracks,
	type LocalAudioTrack,
	type LocalTrack,
	type LocalVideoTrack,
	Track,
	TrackEvent,
} from "livekit-client";
import { useCallback, useEffect, useRef, useState } from "react";

import { detect, platform } from "@/components/call/browser";
import {
	barred,
	diagnose,
	named,
	type Problem,
	prompting,
	watch,
} from "@/components/call/problems";

/**
 * A mono mic with every filter the browser has, so speech-to-text hears the candidate and not
 * the room around them:
 *
 *   echoCancellation  takes the agent's voice, played from the speakers, out of the mic
 *   noiseSuppression  lowers steady noise: a fan, traffic, a keyboard
 *   voiceIsolation    keeps the candidate's voice and drops the rest, others talking or a TV
 *                     included; ignored where the browser or system has none
 *   autoGainControl   evens out the level: a quiet or distant voice louder, a loud one softer
 *
 * Noise suppression and voice isolation each need a moment to ramp up after a pause, and with
 * Speechmatics cut the first syllable of a sentence before it reached speech-to-text; both are on
 * again with ElevenLabs, under test (the palette's "Record the mic" compares).
 */
export const MICROPHONE = {
	channelCount: 1,
	echoCancellation: true,
	noiseSuppression: true,
	voiceIsolation: true,
	autoGainControl: true,
} satisfies AudioCaptureOptions;

/** Both devices, open and live. */
export type Tracks = { camera: LocalVideoTrack; microphone: LocalAudioTrack };

/** The preview while it opens, once both devices are live, or why they did not open. */
export type Preview =
	| { state: "opening" }
	| ({ state: "ready" } & Tracks)
	| { state: "failed"; problem: Problem };

/**
 * Opens both devices at once, so the browser asks once, and tries again by itself when a problem
 * may have cleared or a device ends. Each retry opens again from the start, so the candidate sees
 * it happen. The devices close with the lobby, unless `handOver` gave them to the call.
 * `userAgent` is the request's, so a barred platform fails from the first render.
 */
export function usePreview(userAgent: string | null): {
	preview: Preview;
	retry: () => void;
	handOver: () => void;
} {
	const [preview, setPreview] = useState(() => initial(userAgent));
	const [attempt, setAttempt] = useState(0);
	const handedOver = useRef(false);
	const retry = useCallback(() => {
		setPreview({ state: "opening" });
		setAttempt((count) => count + 1);
	}, []);
	const handOver = useCallback(() => {
		handedOver.current = true;
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: each attempt opens the devices again.
	useEffect(() => {
		let mounted = true;
		const opening = open();
		void opening.then((opened) => {
			if (mounted) setPreview(opened);
		});
		return () => {
			mounted = false;
			if (!handedOver.current) void opening.then(close);
		};
	}, [attempt]);
	useEffect(() => recover(preview, retry), [preview, retry]);
	return { preview, retry, handOver };
}

/** Whether the browser shows its prompt while the devices open. */
export function usePrompt(): boolean {
	const [asking, setAsking] = useState(false);
	useEffect(() => {
		let mounted = true;
		void prompting().then((prompts) => {
			if (mounted) setAsking(prompts);
		});
		return () => {
			mounted = false;
		};
	}, []);
	return asking;
}

/** Failed when `userAgent` is barred, otherwise opening. */
function initial(userAgent: string | null): Preview {
	const problem = userAgent === null ? null : barred(detect(userAgent));
	if (problem === null) return { state: "opening" };
	return failed(problem);
}

/** Opens both devices, or says why they did not open. */
async function open(): Promise<Preview> {
	const problem = barred(platform());
	if (problem !== null) return failed(problem);
	if (!("mediaDevices" in navigator)) return failed({ reason: "unsupported", device: "both" });
	const asked = performance.now();
	const tracks = await safePromise(createLocalTracks({ audio: MICROPHONE, video: true }));
	if (tracks.errored()) {
		const elapsed = performance.now() - asked;
		return failed(await diagnose({ error: tracks.error(), elapsed }));
	}
	return ready(tracks.unwrap());
}

/** The preview for the opened tracks; a device missing or already ended fails under its name. */
function ready(tracks: LocalTrack[]): Preview {
	const camera = tracks.find(isVideo);
	const microphone = tracks.find(isAudio);
	if (live(camera) && live(microphone)) return { state: "ready", camera, microphone };
	for (const track of tracks) track.stop();
	return failed({ reason: "other", device: named(!live(camera), !live(microphone)) });
}

/** The preview for `problem`. */
function failed(problem: Problem): Preview {
	return { state: "failed", problem };
}

/** Whether `track` is the camera. */
function isVideo(track: LocalTrack): track is LocalVideoTrack {
	return track.kind === Track.Kind.Video;
}

/** Whether `track` is the mic. */
function isAudio(track: LocalTrack): track is LocalAudioTrack {
	return track.kind === Track.Kind.Audio;
}

/** Whether `track` opened and still plays. */
function live<T extends LocalTrack>(track: T | undefined): track is T {
	return track?.mediaStreamTrack.readyState === "live";
}

/** Closes the devices, if they opened. */
function close(preview: Preview): void {
	if (preview.state !== "ready") return;
	preview.camera.stop();
	preview.microphone.stop();
}

/** Calls `retry` when what broke `preview` may be fixed, or when a live device ends. */
function recover(preview: Preview, retry: () => void): (() => void) | undefined {
	if (preview.state === "failed") return watch(preview.problem, retry);
	if (preview.state === "ready") return onEnded(preview, retry);
	return undefined;
}

/** Calls `retry` when either device ends, e.g. unplugged. */
function onEnded({ camera, microphone }: Tracks, retry: () => void): () => void {
	camera.on(TrackEvent.Ended, retry);
	microphone.on(TrackEvent.Ended, retry);
	return () => {
		camera.off(TrackEvent.Ended, retry);
		microphone.off(TrackEvent.Ended, retry);
	};
}
