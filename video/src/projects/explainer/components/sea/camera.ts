import { interpolate } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/sea/beats";
import { CAST, HEAPS } from "@/projects/explainer/components/sea/layout";
import type { Format } from "@/projects/explainer/format";
import { localized } from "@/projects/explainer/language";

/**
 * The camera over the heap. All the way out it shows the heap as laid out (scale 1, no turn).
 * All the way in it is `zoom` times closer, turned so the focus bundle stands straight, with
 * that bundle at the heap's `close`. In between it is a single move: zooming about one fixed
 * point of the screen, turning in step with the zoom. Every bundle then travels straight out
 * from that point, the way a real camera's dolly reads, and the pull back retraces the dive
 * exactly, so it returns to the very heap the dive left.
 */

type Point = { x: number; y: number };

/**
 * One format's camera: how much closer it gets all the way in, its turn there in degrees, and
 * the screen point that stays put.
 */
type Rig = { zoom: number; turn: number; pivot: Point };

function rotate({ point, degrees }: { point: Point; degrees: number }): Point {
	const angle = (degrees * Math.PI) / 180;
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

/**
 * The zoom is enough to show the focus bundle at `close.scale` times its natural size: in
 * landscape 1.25 / 0.16 = 7.8125, in portrait 0.9 / 0.14 = 6.43. The turn undoes the focus's
 * tilt: it lies at -2, so the camera turns +2.
 *
 * The pivot is the screen point that stays put through the whole move. All the way in, a point
 * p lands on pivot + zoom * R * (p - pivot), where R turns by `turn`; the focus centre f must
 * land on `close`:
 *
 *   close = pivot + zoom * R * (f - pivot)   so   (I - zoom * R) * pivot = close - zoom * R * f
 *
 * a 2 by 2 system, solved directly. For example, with no turn, f = (1000, 430) and close =
 * (934, 476): pivot = (close - 7.8 f) / (1 - 7.8) = (1009.7, 423.2), just beside the focus.
 */
function rig(format: Format): Rig {
	const { close, size } = HEAPS[format];
	const { focus } = CAST[format];
	const zoom = close.scale / size;
	const turn = -focus.tilt;
	const angle = (turn * Math.PI) / 180;
	const a = 1 - zoom * Math.cos(angle);
	const b = zoom * Math.sin(angle);
	const turned = rotate({ point: focus, degrees: turn });
	const rhs = { x: close.x - zoom * turned.x, y: close.y - zoom * turned.y };
	// The matrix is [[a, b], [-b, a]]; its inverse is [[a, -b], [b, a]] / (a² + b²).
	const det = a * a + b * b;
	const pivot = { x: (a * rhs.x - b * rhs.y) / det, y: (b * rhs.x + a * rhs.y) / det };
	return { zoom, turn, pivot };
}

/** Built per language, like the cast it frames. */
const RIGS = localized(
	(): Record<Format, Rig> => ({ landscape: rig("landscape"), portrait: rig("portrait") }),
);

export type Camera = { scale: number; turn: number; format: Format };

/**
 * How far in the camera is at `frame`: the dive on "CVs", the pull back on "وكله". The zoom
 * moves in log space, so each frame multiplies the scale by the same amount and the push reads
 * as steady, not as a rush at the end. Halfway through the landscape dive the scale is
 * 7.8 ^ 0.5 = 2.8. The turn follows the zoom: halfway in log space it is 1 degree.
 */
export function camera({ frame, format }: { frame: number; format: Format }): Camera {
	const { zoom, turn } = RIGS[format];
	const dive = interpolate(frame, [beats.dive.from, beats.dive.to], [0, 1], {
		...clamp,
		easing: glide,
	});
	const back = interpolate(frame, [beats.back.from, beats.back.to], [0, 1], {
		...clamp,
		easing: glide,
	});
	const depth = dive * (1 - back);
	return { scale: zoom ** depth, turn: turn * depth, format };
}

/** How close the camera is, 0 all the way out to 1 all the way in. */
export function depth({ scale, format }: Camera): number {
	return Math.log(scale) / Math.log(RIGS[format].zoom);
}

/** The camera as an SVG transform on the heap. */
export function transform({ scale, turn, format }: Camera): string {
	const { pivot } = RIGS[format];
	return `translate(${pivot.x} ${pivot.y}) rotate(${turn}) scale(${scale}) translate(${-pivot.x} ${-pivot.y})`;
}

/** Where a point of the heap lands on screen. */
export function project({ point, view }: { point: Point; view: Camera }): Point {
	const { pivot } = RIGS[view.format];
	const turned = rotate({
		point: { x: point.x - pivot.x, y: point.y - pivot.y },
		degrees: view.turn,
	});
	return { x: pivot.x + view.scale * turned.x, y: pivot.y + view.scale * turned.y };
}
