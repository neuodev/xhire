"use client";

/**
 * The lobby's camera and microphone: opened for the preview and its checks, then closed at Join,
 * which points the call at the same devices.
 */

import { safePromise } from "@xhire/common";
import {
	type AudioCaptureOptions,
	createLocalTracks,
	type LocalAudioTrack,
	type LocalTrack,
	type LocalVideoTrack,
	type Room,
	Track,
	TrackEvent,
} from "livekit-client";
import { useCallback, useEffect, useState } from "react";

import {
	diagnose,
	mobile,
	named,
	type Problem,
	prompting,
	unsupported,
	watch,
} from "@/components/call/problems";

/** A mono mic without the noise filters, which clip the start of sentences. */
export const MICROPHONE = {
	channelCount: 1,
	noiseSuppression: false,
	voiceIsolation: false,
} satisfies AudioCaptureOptions;

/**
 * How long a prompt can go unanswered, in milliseconds, before we suspect it is hidden: after a
 * few dismissals, Chrome shows only an icon in the address bar.
 */
const PROMPT_HIDDEN_MS = 6000;

/** The browser's prompt while the devices open: on screen, or likely hidden. */
export type Prompt = "asking" | "hidden";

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
 * it happen.
 */
export function usePreview(): { preview: Preview; retry: () => void } {
	const [preview, setPreview] = useState<Preview>({ state: "opening" });
	const [attempt, setAttempt] = useState(0);
	const retry = useCallback(() => {
		setPreview({ state: "opening" });
		setAttempt((count) => count + 1);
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
			void opening.then(close);
		};
	}, [attempt]);
	useEffect(() => recover(preview, retry), [preview, retry]);
	return { preview, retry };
}

/** The browser's prompt while the devices open, or null when it shows none. */
export function usePrompt(): Prompt | null {
	const [prompt, setPrompt] = useState<Prompt | null>(null);
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		let mounted = true;
		void prompting().then((asking) => {
			if (!asking || !mounted) return;
			setPrompt("asking");
			timer = setTimeout(() => setPrompt("hidden"), PROMPT_HIDDEN_MS);
		});
		return () => {
			mounted = false;
			clearTimeout(timer);
		};
	}, []);
	return prompt;
}

/** Opens both devices, or says why they did not open. */
async function open(): Promise<Preview> {
	if (mobile()) return failed({ reason: "mobile", device: "both" });
	if (unsupported()) return failed({ reason: "unsupported", device: "both" });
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

/** Sets the room to open the devices the preview used, before it connects. */
export async function handOver(room: Room, { camera, microphone }: Tracks): Promise<void> {
	await Promise.all([
		follow({ room, kind: "videoinput", track: camera }),
		follow({ room, kind: "audioinput", track: microphone }),
	]);
}

/** Sets the room's device of `kind` to the one `track` uses. */
async function follow({
	room,
	kind,
	track,
}: {
	room: Room;
	kind: MediaDeviceKind;
	track: LocalTrack;
}): Promise<void> {
	const id = await track.getDeviceId();
	if (id !== undefined) await room.switchActiveDevice(kind, id, false);
}
