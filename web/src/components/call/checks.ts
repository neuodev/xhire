"use client";

/**
 * The lobby's check that the mic hears the candidate. It passes for the mic in use: picking
 * another undoes the pass.
 */

import {
	createAudioAnalyser,
	type LocalAudioTrack,
	type LocalTrack,
	TrackEvent,
} from "livekit-client";
import { useEffect, useRef, useState } from "react";

/** How far the mic level, from 0 to 1, must rise above the room's noise to count as speech. */
const VOICE_ABOVE_NOISE = 0.1;

/**
 * How much the noise estimate may rise per reading: 0.06 a second, so a fan's steady hum is
 * absorbed within seconds while the pauses between words keep it low.
 */
const NOISE_RISE = 0.002;

/** How long the mic must send pure silence, in milliseconds, before it counts as muted. */
const SILENT_MS = 1500;

/** How long the candidate must speak in all, in milliseconds, for the mic to pass. */
const VOICE_MS = 500;

/** How often the mic level is read, in milliseconds: 30 times a second. */
const LEVEL_EVERY_MS = 1000 / 30;

/** LiveKit's meter settings: few bins and no smoothing, so the level follows the voice. */
const ANALYSER = { fftSize: 32, smoothingTimeConstant: 0 };

/**
 * The mic check; `muted` when the mic sends no sound at all, and `wake` starts the meter while
 * the browser holds its audio until a click.
 */
export type Voice = {
	speaking: boolean;
	heard: boolean;
	muted: boolean;
	wake: (() => void) | null;
};

/**
 * Whether the candidate is speaking into `microphone`, and whether they have spoken for VOICE_MS
 * in all, added up across the pauses between words. Example: three words of 0.2 s pass; one cough
 * of 0.1 s does not.
 */
export function useVoice(microphone: LocalAudioTrack): Voice {
	const restarts = useRestarts(microphone);
	const { speaking, muted, wake } = useLevel(microphone, restarts);
	const [passedOn, setPassedOn] = useState<number | null>(null);
	const spoken = useRef({ restarts, ms: 0 });
	const heard = passedOn === restarts;
	useEffect(() => {
		if (!speaking || heard) return;
		if (spoken.current.restarts !== restarts) spoken.current = { restarts, ms: 0 };
		const started = performance.now();
		const timer = setTimeout(() => setPassedOn(restarts), VOICE_MS - spoken.current.ms);
		return () => {
			clearTimeout(timer);
			spoken.current.ms += performance.now() - started;
		};
	}, [speaking, heard, restarts]);
	return { speaking, heard, muted, wake };
}

/**
 * Whether the mic hears speech, and whether it is muted, read here rather than through
 * `useTrackVolume` so the lobby renders only when either changes. Speech is a level VOICE_ABOVE_NOISE
 * over the room's noise, which follows the level down at once and up by NOISE_RISE a reading:
 * a fan's hum soon counts as noise, while a voice keeps rising over it. A muted mic sends samples
 * of exactly zero, which no live mic does, even in a quiet room.
 *
 * Chrome starts the meter's audio suspended on a page not yet clicked, and a stream attached
 * meanwhile stays silent even once resumed, so `wake` builds the meter again, from the click that
 * lets it play.
 */
function useLevel(
	microphone: LocalAudioTrack,
	restarts: number,
): { speaking: boolean; muted: boolean; wake: (() => void) | null } {
	const [speaking, setSpeaking] = useState(false);
	const [muted, setMuted] = useState(false);
	const [asleep, setAsleep] = useState(false);
	const [builds, setBuilds] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a restart swaps the stream; a wake rebuilds.
	useEffect(() => {
		const { analyser, calculateVolume, cleanup } = createAudioAnalyser(microphone, ANALYSER);
		const suspended = analyser.context.state === "suspended";
		setAsleep(suspended);
		const samples = new Float32Array(analyser.fftSize);
		let noise = Number.POSITIVE_INFINITY;
		let soundAt = performance.now();
		const timer = setInterval(() => {
			const volume = calculateVolume();
			noise = Math.min(volume, noise + NOISE_RISE);
			analyser.getFloatTimeDomainData(samples);
			if (samples.some((sample) => sample !== 0)) soundAt = performance.now();
			setSpeaking(volume > noise + VOICE_ABOVE_NOISE);
			setMuted(!suspended && performance.now() - soundAt > SILENT_MS);
		}, LEVEL_EVERY_MS);
		return () => {
			clearInterval(timer);
			void cleanup();
		};
	}, [microphone, restarts, builds]);
	const wake = asleep ? () => setBuilds((count) => count + 1) : null;
	return { speaking, muted, wake };
}

/** How many times `track` has restarted, as it does on a switch to another device. */
function useRestarts(track: LocalTrack): number {
	const [restarts, setRestarts] = useState(0);
	useEffect(() => {
		const count = () => setRestarts((total) => total + 1);
		track.on(TrackEvent.Restarted, count);
		return () => void track.off(TrackEvent.Restarted, count);
	}, [track]);
	return restarts;
}
