import { z } from "zod";

import type { Point } from "@/components/landing/motion";

/**
 * The mark's shape, for /join's dot matrix. Next imports an SVG as an image, never as its text,
 * so brand/black/mark.svg's viewBox and path are copied here as they are; its test reads the
 * file and fails once they differ, so a new logo cannot leave the dots behind.
 */

/** brand/black/mark.svg's viewBox size and path, in the mark's units. */
export const MARK = {
	width: 72.858,
	height: 75.284,
	path: "M1.715 3.583A3.9 3.9 0 0 0 0.67 8.999L17.089 33.272A7.8 7.8 0 0 1 17.089 42.012L0.67 66.285A3.9 3.9 0 0 0 1.715 71.701L6.022 74.614A3.9 3.9 0 0 0 11.437 73.569L27.857 49.296A20.8 20.8 0 0 0 27.857 25.988L11.437 1.715A3.9 3.9 0 0 0 6.022 0.67ZM66.836 0.67A3.9 3.9 0 0 0 61.421 1.715L45.001 25.988A20.8 20.8 0 0 0 45.001 49.296L61.421 73.569A3.9 3.9 0 0 0 66.836 74.614L71.143 71.701A3.9 3.9 0 0 0 72.188 66.285L55.769 42.012A7.8 7.8 0 0 1 55.769 33.272L72.188 8.999A3.9 3.9 0 0 0 71.143 3.583Z",
};

/** How many straight lines stand in for each arc: under 0.06 units off, on the widest. */
const ARC_STEPS = 8;

/** An arc of the outline: from one point to the next, its radius, and its turn on screen. */
type Arc = { from: Point; to: Point; radius: number; clockwise: boolean };

/** The mark's chevrons as polygons, in its own units. */
export const CHEVRONS = polygons(MARK.path);

/**
 * A path's shapes as polygons, one per move. mark.svg draws with absolute moves (M), lines (L),
 * circular arcs the short way round (A) and closes (Z); each arc becomes ARC_STEPS lines.
 *   "M0 0L10 0A5 5 0 0 1 10 10Z" → [[(0, 0), (10, 0), 8 points along the arc to (10, 10)]]
 */
export function polygons(path: string): Point[][] {
	const shapes: Point[][] = [];
	for (const [, command, args] of path.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
		const values = [...args.matchAll(/-?[\d.]+/g)].map(([value]) => Number(value));
		if (command === "M") shapes.push([]);
		const shape = shapes.at(-1);
		if (shape === undefined) throw new Error("A path draws before it moves");
		shape.push(...pointsOf(command, values, shape.at(-1)));
	}
	return shapes;
}

/**
 * Where one command takes the outline: M and L to their point, A along its arc, Z nowhere.
 * An arc's numbers are its radii, rotation, large-arc and sweep flags, then its end.
 */
function pointsOf(command: string, values: number[], from: Point | undefined): Point[] {
	if (command === "Z") return [];
	if (command === "M" || command === "L") {
		const [x, y] = numbers(values, 2);
		return [{ x, y }];
	}
	if (command !== "A" || from === undefined) throw new Error(`A path's ${command} is not read`);
	const [radius, , , , sweep, x, y] = numbers(values, 7);
	return arcPoints({ from, to: { x, y }, radius, clockwise: sweep === 1 });
}

/** A command's numbers, exactly as many as it takes. */
function numbers(values: number[], count: number): number[] {
	return z.array(z.number()).length(count).parse(values);
}

/**
 * The points along a circular arc, the shorter way round (SVG's large-arc flag 0), its start
 * left out. Its centre is SVG's arc-to-centre conversion (F.6.5): on the chord's perpendicular
 * bisector, on the side the arc turns round.
 */
function arcPoints({ from, to, radius, clockwise }: Arc): Point[] {
	/** How far the centre sits from the chord's middle, over half the chord, signed by the turn. */
	const half = Math.hypot(to.x - from.x, to.y - from.y) / 2;
	const offset = (Math.sqrt(Math.max(radius ** 2 - half ** 2, 0)) / half) * (clockwise ? 1 : -1);
	const centre = {
		x: (from.x + to.x) / 2 - (offset * (to.y - from.y)) / 2,
		y: (from.y + to.y) / 2 + (offset * (to.x - from.x)) / 2,
	};

	/** The turn from start to end, positive clockwise on screen: never past half a circle. */
	const start = Math.atan2(from.y - centre.y, from.x - centre.x);
	const turn = Math.atan2(to.y - centre.y, to.x - centre.x) - start;
	const sweep = turn - Math.sign(turn) * (clockwise === turn > 0 ? 0 : 2 * Math.PI);

	return Array.from({ length: ARC_STEPS }, (_, i) => {
		const angle = start + (sweep * (i + 1)) / ARC_STEPS;
		return { x: centre.x + radius * Math.cos(angle), y: centre.y + radius * Math.sin(angle) };
	});
}
