"use client";

import { useDirection } from "@/hooks/direction";

/**
 * What a scene of the journey is drawn from: how far its step has gone, from 0 to 1, and the
 * clock, which keeps it moving while the visitor reads.
 */
export type SceneProps = { p: number; time: number };

/** The job the story follows, by its short link's code (JOB_CODE's format). */
export const JOB_CODE = "k3P9x2a";

/** Every scene is laid out on this stage, in pixels from its top left. */
export const STAGE = { width: 560, height: 480 } as const;

/**
 * The page's direction, and the stage mirrored to it: scenes are laid out for Arabic, with what
 * moves on flowing leftward; in English it flows rightward.
 */
export function useFlow() {
	const dir = useDirection();
	const mirror = ({ x, width }: { x: number; width: number }) =>
		dir === "rtl" ? x : STAGE.width - x - width;
	return { dir, mirror };
}
