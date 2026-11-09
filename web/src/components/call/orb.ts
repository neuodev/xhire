import { useEffect, useState } from "react";

/**
 * How the agent's X moves (components/call/agent.tsx), as numbers its shader takes, each state
 * livelier than the last: a light drift while it waits, a medium one while it thinks, and the
 * highest, following its voice, while it speaks.
 */

/** How long the loudness takes to rise most of the way to a louder sound, in ms: a syllable's start. */
const RISE_MS = 120;

/** How long it takes to fall most of the way, in ms: slow enough to carry across gaps between words. */
const FALL_MS = 450;

/** Closer than this to where it is heading, the loudness is there, and stops asking for frames. */
const SETTLED = 0.005;

/** The shortest step a frame is counted as, in ms, so that a frame with no time still moves on. */
const MIN_STEP_MS = 1;

/** How much of the X the moving patches cover when nothing is loud: Nintendo Water's own. */
const REST_PROPORTION = 0.42;

/** How much more of it they cover at the loudest: 0.42 + 0.12 = 0.54. */
const PROPORTION_PER_LOUDNESS = 0.12;

/** How fast the colours drift while the agent waits: light. */
const WAITING_SPEED = 0.12;

/** How fast they drift while it thinks: medium. */
const THINKING_SPEED = 0.45;

/** How fast they move while it speaks, in silence between words: already above thinking. */
const SPEAKING_SPEED = 0.6;

/** How much faster they move at the loudest: 0.6 + 0.4 = 1. */
const SPEED_PER_LOUDNESS = 0.4;

/** What the shader is told: how fast to move, and how much of the X the patches cover. */
type OrbMotion = { speed: number; proportion: number };

/** The X for anyone who asked for less motion: nothing moves, and the shader draws no frames. */
const STILL: OrbMotion = { speed: 0, proportion: REST_PROPORTION };

/** What the agent is doing, as the X shows it. */
export type OrbState = "waiting" | "thinking" | "talking";

/**
 * Speaking wins over thinking, as a reply can start while a tool still runs:
 *   speaking → talking;  digesting → thinking;  neither → waiting
 */
export function readOrbState({
	digesting,
	speaking,
}: {
	digesting: boolean;
	speaking: boolean;
}): OrbState {
	if (speaking) return "talking";
	if (digesting) return "thinking";
	return "waiting";
}

/**
 * The loudness after `elapsed` ms of moving towards `target`, rising fast and falling slowly, so the
 * X jumps with a syllable and does not flicker between words. Each step closes a share of the
 * distance: 1 − e^(−elapsed / time).
 *   0 → 1 over 120 ms   → 0.63
 *   1 → 0 over 450 ms   → 0.37
 *   0.999 → 1           → 1, as it is close enough to have arrived
 */
export function easeLoudness(current: number, target: number, elapsed: number): number {
	/** Getting louder takes the short time, so a syllable lands at once; quieter, the long one. */
	const time = target > current ? RISE_MS : FALL_MS;

	/**
	 * How much of the distance left this step covers, by how long the step took, so the X moves
	 * alike at 60 and at 120 frames a second.
	 *   16 ms, rising   → 1 − e^(−16 / 120) = 0.125
	 *   120 ms, rising  → 1 − e^(−120 / 120) = 0.63
	 */
	const share = 1 - Math.exp(-elapsed / time);

	/** Moves that share of the way: from 0.2 towards 1, a share of 0.125 → 0.2 + 0.8 × 0.125 = 0.3. */
	const next = current + (target - current) * share;

	/** A share of what is left never reaches the end, so close enough counts as there. */
	if (Math.abs(target - next) < SETTLED) return target;
	return next;
}

/**
 * How the X moves in this state:
 *   waiting                → speed 0.12, the patches at rest
 *   thinking               → speed 0.45, the patches at rest
 *   speaking, silent       → speed 0.6, the patches at rest
 *   speaking, at the loudest → speed 1, the patches over 0.54 of the X
 *   asked for less motion  → still, whatever the agent is doing
 */
export function orbMotion({
	digesting,
	speaking,
	loudness,
	reduced,
}: {
	digesting: boolean;
	speaking: boolean;
	loudness: number;
	reduced: boolean;
}): OrbMotion {
	if (reduced) return STILL;
	if (speaking)
		return {
			speed: SPEAKING_SPEED + loudness * SPEED_PER_LOUDNESS,
			proportion: REST_PROPORTION + loudness * PROPORTION_PER_LOUDNESS,
		};
	if (digesting) return { speed: THINKING_SPEED, proportion: REST_PROPORTION };
	return { speed: WAITING_SPEED, proportion: REST_PROPORTION };
}

/**
 * The voice's level, smoothed frame by frame (easeLoudness). It asks for frames only while it is
 * still moving, so a silent agent costs nothing.
 */
export function useLoudness(target: number): number {
	const [loudness, setLoudness] = useState(0);

	/** One step towards the level, which runs again as long as the loudness keeps changing. */
	useEffect(() => {
		if (loudness === target) return;
		const started = performance.now();
		const frame = requestAnimationFrame((now) =>
			setLoudness((current) => easeLoudness(current, target, Math.max(now - started, MIN_STEP_MS))),
		);
		return () => cancelAnimationFrame(frame);
	}, [loudness, target]);

	return loudness;
}
