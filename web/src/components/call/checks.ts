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
import { useEffect, useState } from "react";

/** The mic level, from 0 to 1, that counts as a voice. */
const VOICE_LEVEL = 0.1;

/** How often the mic level is read, in milliseconds: 30 times a second. */
const LEVEL_EVERY_MS = 1000 / 30;

/** LiveKit's meter settings: few bins and no smoothing, so the level follows the voice. */
const ANALYSER = { fftSize: 32, smoothingTimeConstant: 0 };

/** The mic check; `wake` starts the meter while the browser holds its audio until a click. */
export type Voice = {
	speaking: boolean;
	heard: boolean;
	wake: (() => void) | null;
};

/**
 * Whether the candidate is speaking into `microphone`, and whether it has heard them at all: any
 * speech passes the check. The level is read here rather than through `useTrackVolume` so the
 * lobby renders only when it changes. A switch to another mic builds the meter again, so it must
 * hear them again.
 *
 * Chrome starts the meter's audio suspended on a page not yet clicked, and a stream attached
 * meanwhile stays silent even once resumed, so `wake` builds the meter again, from the click that
 * lets it play.
 */
export function useVoice(microphone: LocalAudioTrack): Voice {
	const restarts = useRestarts(microphone);
	const [speaking, setSpeaking] = useState(false);
	const [heard, setHeard] = useState(false);
	const [asleep, setAsleep] = useState(false);
	const [builds, setBuilds] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: a restart swaps the stream; a wake rebuilds.
	useEffect(() => {
		const { analyser, calculateVolume, cleanup } = createAudioAnalyser(microphone, ANALYSER);
		setAsleep(analyser.context.state === "suspended");
		setHeard(false);
		const timer = setInterval(() => {
			const loud = calculateVolume() > VOICE_LEVEL;
			setSpeaking(loud);
			if (loud) setHeard(true);
		}, LEVEL_EVERY_MS);
		return () => {
			clearInterval(timer);
			void cleanup();
		};
	}, [microphone, restarts, builds]);
	const wake = asleep ? () => setBuilds((count) => count + 1) : null;
	return { speaking, heard, wake };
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
