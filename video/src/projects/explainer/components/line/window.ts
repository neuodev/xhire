import { interpolate } from "remotion";
import type { Point } from "@/projects/explainer/components/line/layout";
import { clamp } from "@/projects/explainer/components/motion";
import { SAFE } from "@/projects/explainer/format";

/**
 * Portrait: the safe zone as a window onto a line far bigger than it. Anything drawn through it
 * fades out just before it reaches the zone's edge, so as the camera moves, people and tags
 * slip out of sight without ever crossing it. Settled shots keep everything at least 22 px in,
 * where it shows in full.
 */

/** A box by its centre and half its size, in px on screen. */
export type Extent = { x: number; y: number; halfWidth: number; halfHeight: number };

/**
 * The gap kept clear inside each edge, where everything is gone, and how far in from there a
 * box takes to fade in.
 */
const CLEAR = 2;
const FADE = 20;

/**
 * The half size of an avatar with its ring, which sits 29 of the avatar's 48 units out from
 * its centre (avatar.tsx).
 * Example: an 88 px avatar reaches 88 x 29 / 48 = 53 px out from its centre.
 */
export function ringed({ x, y, size }: Point & { size: number }): Extent {
	const half = (size * 29) / 48;
	return { x, y, halfWidth: half, halfHeight: half };
}

/**
 * How much of a box shows through the window, 0 to 1: set by the edge it is closest to.
 * Example: a box whose right edge is at x 928 is 940 - 928 = 12 px from the right edge, 10 px
 * past the clear gap, so it shows at 10 / 20 = 0.5; at x 918 or further in, in full.
 */
export function visibility({ x, y, halfWidth, halfHeight }: Extent): number {
	const room = Math.min(
		x - halfWidth - SAFE.left,
		SAFE.right - x - halfWidth,
		y - halfHeight - SAFE.top,
		SAFE.bottom - y - halfHeight,
	);
	return interpolate(room, [CLEAR, CLEAR + FADE], [0, 1], clamp);
}
