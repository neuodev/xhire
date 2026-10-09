import { interpolate } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/sea/beats";
import { CLOSE, focus, SIZE } from "@/projects/explainer/components/sea/layout";

// The camera over the heap. All the way out it shows the heap as laid out (scale 1, no turn).
// All the way in it is `ZOOM` times closer, turned so the focus bundle stands straight, with
// that bundle at `CLOSE`. In between it is a single move: zooming about one fixed point of the
// screen, turning in step with the zoom. Every bundle then travels straight out from that point,
// the way a real camera's dolly reads, and the pull back retraces the dive exactly, so it
// returns to the very heap the dive left.

// How much closer the camera gets: enough to show the focus bundle at `CLOSE.scale` times its
// natural size. 1.25 / 0.16 = 7.8125.
const ZOOM = CLOSE.scale / SIZE;

// The turn all the way in, in degrees: the focus lies at -2, so the camera turns +2.
const TURN = -focus.tilt;

type Point = { x: number; y: number };

function rotate({ point, degrees }: { point: Point; degrees: number }): Point {
	const angle = (degrees * Math.PI) / 180;
	const cos = Math.cos(angle);
	const sin = Math.sin(angle);
	return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

// The screen point that stays put through the whole move. All the way in, a point p lands on
// pivot + ZOOM * R * (p - pivot), where R turns by TURN; the focus centre f must land on CLOSE:
//
//   CLOSE = pivot + ZOOM * R * (f - pivot)   so   (I - ZOOM * R) * pivot = CLOSE - ZOOM * R * f
//
// a 2 by 2 system, solved directly. For example, with no turn, f = (1000, 430) and CLOSE =
// (934, 476): pivot = (CLOSE - 7.8 f) / (1 - 7.8) = (1009.7, 423.2), just beside the focus.
function solvePivot(): Point {
	const angle = (TURN * Math.PI) / 180;
	const a = 1 - ZOOM * Math.cos(angle);
	const b = ZOOM * Math.sin(angle);
	const turned = rotate({ point: focus, degrees: TURN });
	const rhs = { x: CLOSE.x - ZOOM * turned.x, y: CLOSE.y - ZOOM * turned.y };
	// The matrix is [[a, b], [-b, a]]; its inverse is [[a, -b], [b, a]] / (a² + b²).
	const det = a * a + b * b;
	return { x: (a * rhs.x - b * rhs.y) / det, y: (b * rhs.x + a * rhs.y) / det };
}

const PIVOT = solvePivot();

export type Camera = { scale: number; turn: number };

// How far in the camera is at `frame`: the dive on "CVs", the pull back on "وكله". The zoom
// moves in log space, so each frame multiplies the scale by the same amount and the push reads
// as steady, not as a rush at the end. Halfway through the dive the scale is 7.8 ^ 0.5 = 2.8.
// The turn follows the zoom: halfway in log space it is 1 degree.
export function camera(frame: number): Camera {
	const dive = interpolate(frame, [beats.dive.from, beats.dive.to], [0, 1], {
		...clamp,
		easing: glide,
	});
	const back = interpolate(frame, [beats.back.from, beats.back.to], [0, 1], {
		...clamp,
		easing: glide,
	});
	const depth = dive * (1 - back);
	return { scale: ZOOM ** depth, turn: TURN * depth };
}

// How close the camera is, 0 all the way out to 1 all the way in.
export function depth({ scale }: Camera): number {
	return Math.log(scale) / Math.log(ZOOM);
}

// The camera as an SVG transform on the heap.
export function transform({ scale, turn }: Camera): string {
	return `translate(${PIVOT.x} ${PIVOT.y}) rotate(${turn}) scale(${scale}) translate(${-PIVOT.x} ${-PIVOT.y})`;
}

// Where a point of the heap lands on screen.
export function project({ point, view }: { point: Point; view: Camera }): Point {
	const turned = rotate({
		point: { x: point.x - PIVOT.x, y: point.y - PIVOT.y },
		degrees: view.turn,
	});
	return { x: PIVOT.x + view.scale * turned.x, y: PIVOT.y + view.scale * turned.y };
}
