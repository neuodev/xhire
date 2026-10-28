import type { SVGProps } from "react";

import type { Point } from "@/components/landing/motion";

/**
 * The invite illustrations' drawing kit, after DESIGN.md's isometric wireframes: 2:1 dimetric
 * blocks with rounded corners, 0.5px strokes, solids filled with the page so they hide what is
 * behind them, and dashed connectors. Everything is drawn in the page's own tokens, so it
 * follows the light and dark themes.
 */

/** A point in an illustration's world, in px: x runs to the lower right, y to the lower left, z up. */
export type Point3 = { x: number; y: number; z: number };

/** A block in the world: its back-bottom corner and its size along x (w), y (d) and z (h). */
export type Block = Point3 & { w: number; d: number; h: number };

/** A flat rectangle in the world: a block with no height. */
export type Rect = Omit<Block, "h">;

/** How a line is drawn: `edge` for what faces the viewer, `hidden` for what lies behind. */
export type Tone = "edge" | "hidden" | "lit";

/** DESIGN.md's wireframe stroke, in px. */
const STROKE = 0.5;

/** How round a block's corners are seen from above, in world px. */
const RADIUS = 12;

/** How many straight steps draw each rounded corner's quarter turn: enough to read as a curve. */
const STEPS = 8;

/** DESIGN.md's connector dash: 1px drawn, 3px gap. */
const DASH = "1 3";

/**
 * The colour of each tone: front edges in body text, hidden ones on the hairline, and the one
 * thing an illustration is about in ink.
 */
const COLOUR: Record<Tone, string> = {
	edge: "var(--body)",
	hidden: "var(--hairline)",
	lit: "var(--ink)",
};

/**
 * A world point on screen, 2:1 dimetric: each px along x moves 1 right and ½ down, along y 1 left
 * and ½ down, along z 1 up, so the floor's edges run at atan(½) = 26.57°.
 * iso({ x: 40, y: 20, z: 10 }) → { x: 40 − 20 = 20, y: (40 + 20) / 2 − 10 = 20 }.
 */
export function iso({ x, y, z }: Point3): Point {
	return { x: x - y, y: (x + y) / 2 - z };
}

/**
 * How round a rectangle's corners are: RADIUS, or half its shorter side when that is less, so a
 * narrow one turns into a pill rather than folding over. 128 × 88 → 12; 40 × 16 → 8.
 */
export function radius({ w, d }: Pick<Rect, "w" | "d">): number {
	return Math.min(RADIUS, w / 2, d / 2);
}

/**
 * A block as the viewer sees it: its silhouette filled with the page, then its rounded top. A
 * rounded block has no sharp vertical edge to draw; its sides are only the silhouette's curve
 * from the top down to the bottom.
 */
export function Box({ block, tone = "edge" }: { block: Block; tone?: Tone }) {
	const top = outline({ ...block, z: block.z + block.h });
	const bottom = outline(block);

	return (
		<g>
			<path d={path(hull([...top, ...bottom].map(iso)))} fill="var(--canvas)" {...stroke(tone)} />
			<path d={path(top.map(iso))} fill="var(--canvas)" {...stroke(tone)} />
		</g>
	);
}

/**
 * A flat rounded outline on the floor or a block's top, at height z. With `dashed`, it marks
 * where something is not (yet).
 */
export function Plate({
	rect,
	tone = "edge",
	dashed = false,
}: {
	rect: Rect;
	tone?: Tone;
	dashed?: boolean;
}) {
	return <path d={path(outline(rect).map(iso))} fill="none" {...stroke(tone, dashed)} />;
}

/** A straight line between two world points, solid or dashed. */
export function Line({
	from,
	to,
	tone = "edge",
	dashed = false,
}: {
	from: Point3;
	to: Point3;
	tone?: Tone;
	dashed?: boolean;
}) {
	const start = iso(from);
	const end = iso(to);
	return <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} {...stroke(tone, dashed)} />;
}

/** A rectangle's centre at its height: { x: −64, y: −44, w: 128, d: 88, z: 8 } → (0, 0, 8). */
export function centre({ x, y, z, w, d }: Rect): Point3 {
	return { x: x + w / 2, y: y + d / 2, z };
}

/** The SVG attributes a stroke is drawn with. */
type Stroke = Pick<
	SVGProps<SVGElement>,
	"stroke" | "strokeWidth" | "strokeDasharray" | "strokeLinecap" | "strokeLinejoin" | "vectorEffect"
>;

/** The SVG stroke attributes of a tone, dashed or solid, rounded at its joins and caps. */
function stroke(tone: Tone, dashed = false): Stroke {
	return {
		stroke: COLOUR[tone],
		strokeWidth: STROKE,
		strokeDasharray: dashed ? DASH : undefined,
		strokeLinecap: "round",
		strokeLinejoin: "round",
		vectorEffect: "non-scaling-stroke",
	};
}

/**
 * A rounded rectangle's outline in the world, clockwise seen from above: a quarter circle round
 * each corner, centred `radius` in from both its sides. The first corner is the back-right one,
 * (x + w, y), its arc running from −90° (on the back edge) to 0° (on the right edge); then the
 * front-right, front-left and back-left, 90° on each.
 * { x: 0, y: 0, w: 40, d: 30, z: 0 } with radius 12 starts at (28, 0) and reaches (40, 12).
 */
function outline(rect: Rect): Point3[] {
	const { x, y, z, w, d } = rect;
	const r = radius(rect);
	const corners = [
		{ x: x + w - r, y: y + r, from: -90 },
		{ x: x + w - r, y: y + d - r, from: 0 },
		{ x: x + r, y: y + d - r, from: 90 },
		{ x: x + r, y: y + r, from: 180 },
	];

	return corners.flatMap((corner) =>
		Array.from({ length: STEPS + 1 }, (_, i) => {
			const angle = ((corner.from + (i * 90) / STEPS) * Math.PI) / 180;
			return { x: corner.x + r * Math.cos(angle), y: corner.y + r * Math.sin(angle), z };
		}),
	);
}

/** A closed SVG path through screen points, rounded to 0.01 px: "M 0 0 L 10 0 L 10 5 Z". */
function path(points: Point[]): string {
	return `M ${points.map(({ x, y }) => `${round(x)} ${round(y)}`).join(" L ")} Z`;
}

/** A coordinate to 0.01 px, so the markup stays short: 12.3456 → 12.35. */
function round(value: number): number {
	return Math.round(value * 100) / 100;
}

/**
 * The convex hull round screen points (Andrew's monotone chain): the outline a block's top and
 * bottom make together, which is its silhouette since the block is convex. Points are sorted
 * left to right, then the lower and upper chains are each built by dropping any point that would
 * make a turn the wrong way.
 */
function hull(points: Point[]): Point[] {
	const sorted = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
	const lower = chain(sorted);
	const upper = chain([...sorted].reverse());
	return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** One side of the hull: each point in turn, after dropping the last ones it would bend back on. */
function chain(points: Point[]): Point[] {
	return points.reduce<Point[]>((kept, point) => {
		while (bends(kept, point)) kept.pop();
		kept.push(point);
		return kept;
	}, []);
}

/**
 * Whether the last two kept points and the next turn clockwise or run straight, so the middle one
 * lies inside the hull: (0, 0), (1, 1), (2, 0) bends; (0, 0), (1, −1), (2, 0) does not.
 */
function bends(kept: Point[], next: Point): boolean {
	const a = kept.at(-2);
	const b = kept.at(-1);
	if (!a || !b) return false;
	return (b.x - a.x) * (next.y - a.y) - (b.y - a.y) * (next.x - a.x) <= 0;
}
