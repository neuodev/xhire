import { type Block, Box, centre, Line, Plate } from "@/components/landing/invite/iso";
import { Art } from "@/components/landing/invite/panel";

/**
 * Opening in batches: three stacks of plates on a dashed floor, one batch each, and
 * the farthest stack's top plate, lit, lifting off as its batch is let in. It is the farthest so
 * it rises into open space, clear of the stacks in front.
 */

/** A plate, in px: 56 square, 5 high. */
const PLATE = { w: 56, d: 56, h: 5 };

/** The gap between two plates of a stack, in px. */
const GAP = 4;

/** How many plates a stack holds. */
const PLATES = 3;

/** One plate's rise up its stack, in px: 5 high and a 4 px gap = 9. */
const RISE = PLATE.h + GAP;

/** How many stacks stand in a row along y. */
const STACKS = 3;

/** The first stack's back corner along y, in px. */
const FIRST_ROW = -88;

/** How far apart the stacks stand along y, in px: 72, a 16 px aisle between two 56 px plates. */
const ROW_SPACING = 72;

/** Every stack's back corner along x, in px. */
const COLUMN = 0;

/** The stacks' back corners along y, back to front: −88, −16, 56. */
const ROWS = Array.from({ length: STACKS }, (_, i) => FIRST_ROW + i * ROW_SPACING);

/** The nearest stack's back corner along y: −88 + 2 × 72 = 56. */
const NEAREST = FIRST_ROW + (STACKS - 1) * ROW_SPACING;

/** How far the lifted plate rises above its place, in px. */
const LIFT = 40;

/** The floor's margin round the stacks, in px. */
const MARGIN = 24;

/**
 * The floor under the stacks, MARGIN past them on every side: along y from −88 − 24 = −112 to
 * 56 + 56 + 24 = 136, so 248 deep; along x 56 + 2 × 24 = 104 wide.
 */
const FLOOR = {
	x: COLUMN - MARGIN,
	y: FIRST_ROW - MARGIN,
	z: 0,
	w: PLATE.w + 2 * MARGIN,
	d: NEAREST + PLATE.d + MARGIN - (FIRST_ROW - MARGIN),
};

/** The top plate's place on the farthest stack: 2 × 9 = 18 up. */
const TOP: Block = { ...PLATE, x: COLUMN, y: FIRST_ROW, z: (PLATES - 1) * RISE };

/** The top plate lifted off, LIFT above its place: 18 + 40 = 58 up. */
const LIFTED: Block = { ...TOP, z: TOP.z + LIFT };

/** The plates of the stack at `y`, bottom up: plate i sits at i × RISE (0, 9, 18). */
function stack(y: number, count: number): Block[] {
	return Array.from({ length: count }, (_, i) => ({ ...PLATE, x: COLUMN, y, z: i * RISE }));
}

/**
 * Every plate still on a stack, back to front so the nearer cover the farther: the farthest
 * stack without its top plate, the nearer ones whole.
 */
const STACKED = ROWS.flatMap((y) => stack(y, y === FIRST_ROW ? PLATES - 1 : PLATES));

/**
 * The floor, the stacked plates, the dashed outline of the top plate's place with a plumb line
 * from its centre, and the plate itself, lifted.
 */
export function Batches() {
	const place = centre({ ...TOP, z: TOP.z + TOP.h });

	return (
		<Art>
			<Plate rect={FLOOR} tone="hidden" dashed />
			{STACKED.map((plate) => (
				<Box key={`${plate.y},${plate.z}`} block={plate} />
			))}
			<Plate rect={{ ...TOP, z: TOP.z + TOP.h }} dashed />
			<Line from={place} to={{ ...place, z: LIFTED.z }} tone="hidden" dashed />
			<g className="motion-safe:animate-float [animation-delay:-1s]">
				<Box block={LIFTED} tone="lit" />
			</g>
		</Art>
	);
}
