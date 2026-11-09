/**
 * The 404 page's illustration, after DESIGN.md's isometric wireframes (landing/invite/iso.tsx): a
 * grid of dashed slots with nothing in them, and in the middle the one stack still standing, its
 * top plate lifting off.
 *
 *        ┌ ┐
 *     ┌ ┐   ┌ ┐
 *  ┌ ┐  ███  ┌ ┐
 *     └ ┘   └ ┘
 *        └ ┘
 */

import { type Block, Box, centre, Line, Plate, type Rect } from "@/components/landing/invite/iso";
import { Art } from "@/components/landing/invite/panel";

/** A slot's size on the floor, in px. */
const TILE = { w: 40, d: 40 };

/** A plate's height, in px. */
const PLATE_HEIGHT = 5;

/** The gap between two plates of the stack, in px. */
const PLATE_GAP = 4;

/** One plate's rise up the stack, in px: 5 high and a 4 px gap = 9. */
const RISE = PLATE_HEIGHT + PLATE_GAP;

/** How many plates the stack holds, the lifted one included. */
const PLATES = 4;

/**
 * How far the top plate rises above its place, in px: enough to clear the slot behind the stack,
 * whose far corner shows 72 px above the origin. At 27 + 65 = 92 up, the plate's near corner shows
 * at 92 − 20 = 72, so the two only touch.
 */
const LIFT = 65;

/** How many slots run along each side of the grid. */
const SLOTS_PER_SIDE = 3;

/** How far apart the slots stand, in px: 52, a 12 px aisle between two 40 px slots. */
const SPACING = 52;

/** The floor's margin round the grid, in px. */
const MARGIN = 14;

/** The grid's side, in px: 3 × 40 + 2 × 12 = 144. */
const SIDE = SLOTS_PER_SIDE * SPACING - (SPACING - TILE.w);

/** The first slot's back corner along either axis, centring the grid on the origin: −144 / 2 = −72. */
const FIRST = -SIDE / 2;

/** The middle slot's back corner along either axis, centring it on the origin: −40 / 2 = −20. */
const MIDDLE = -TILE.w / 2;

/** Where the slots stand along either axis, back to front: −72, −20, 32. */
const OFFSETS = Array.from({ length: SLOTS_PER_SIDE }, (_, i) => FIRST + i * SPACING);

/** Every slot on the floor but the middle one, which the stack stands on: 3 × 3 − 1 = 8. */
const SLOTS: Rect[] = OFFSETS.flatMap((x) => OFFSETS.map((y) => ({ ...TILE, x, y, z: 0 }))).filter(
	(slot) => slot.x !== MIDDLE || slot.y !== MIDDLE,
);

/** The floor under the grid, MARGIN past it on every side: from −72 − 14 = −86, 144 + 28 = 172 wide. */
const FLOOR: Rect = {
	x: FIRST - MARGIN,
	y: FIRST - MARGIN,
	z: 0,
	w: SIDE + 2 * MARGIN,
	d: SIDE + 2 * MARGIN,
};

/** A plate of the middle stack, its bottom at `z`. */
function plateAt(z: number): Block {
	return { ...TILE, x: MIDDLE, y: MIDDLE, z, h: PLATE_HEIGHT };
}

/** The plates still on the stack, bottom up: the first three of four, at z 0, 9 and 18. */
const STACKED = Array.from({ length: PLATES - 1 }, (_, i) => plateAt(i * RISE));

/** The top plate's place on the stack, 3 × 9 = 27 up. */
const TOP = plateAt((PLATES - 1) * RISE);

/** The top plate lifted off, LIFT above its place: 27 + 65 = 92 up. */
const LIFTED = plateAt(TOP.z + LIFT);

/**
 * The floor and its empty slots, the stack, a plumb line from the top plate's place, and the plate
 * itself, floating.
 */
export function Missing() {
	const place = centre(TOP);

	return (
		<Art>
			<Plate rect={FLOOR} tone="hidden" dashed />
			{SLOTS.map((slot) => (
				<Plate key={`${slot.x},${slot.y}`} rect={slot} dashed />
			))}
			{STACKED.map((plate) => (
				<Box key={plate.z} block={plate} />
			))}
			<Line from={place} to={{ ...place, z: LIFTED.z }} tone="hidden" dashed />
			<g className="motion-safe:animate-float">
				<Box block={LIFTED} tone="lit" />
			</g>
		</Art>
	);
}
