import { type Block, Box, centre, Line, Plate } from "@/components/landing/invite/iso";
import { Art } from "@/components/landing/invite/panel";

/**
 * Joining the waitlist: a queue of slabs along a dashed rail, and the visitor's own,
 * lit, hovering over the empty slot at its end, about to settle in.
 */

/** A slab of the queue, in px: 44 along x, 60 along y, 6 high. */
const SLAB = { w: 44, d: 60, h: 6 };

/** How far apart the slabs sit along x, in px: each starts 58 after the last, a 14 px gap. */
const SPACING = 58;

/** How many slabs wait in the queue, before the visitor's. */
const WAITING = 4;

/** The first slab's back corner along x, in px: −138, so the five run from −138 to 138. */
const START = -138;

/** How high the visitor's slab hovers over its slot, in px. */
const HOVER = 18;

/** The rail runs this far along x either side of the origin, in px: past both ends of the queue. */
const RAIL = 160;

/**
 * The slabs, back to front so each nearer one covers the last: slab i starts at
 * START + i × SPACING (−138, −80, −22, 36), centred on the rail at y = −30.
 */
const SLABS: Block[] = Array.from({ length: WAITING }, (_, i) => ({
	...SLAB,
	x: START + i * SPACING,
	y: -SLAB.d / 2,
	z: 0,
}));

/** The visitor's slot, the fifth: START + 4 × SPACING = 94. */
const SLOT: Block = { ...SLAB, x: START + WAITING * SPACING, y: -SLAB.d / 2, z: 0 };

/** The rail under it all, the waiting slabs, the empty slot, and the visitor's slab over it. */
export function Queue() {
	return (
		<Art>
			<Line from={{ x: -RAIL, y: 0, z: 0 }} to={{ x: RAIL, y: 0, z: 0 }} tone="hidden" dashed />
			{SLABS.map((slab) => (
				<Box key={slab.x} block={slab} />
			))}
			<Plate rect={SLOT} dashed />
			<Line from={centre(SLOT)} to={{ ...centre(SLOT), z: HOVER }} tone="hidden" dashed />
			<g className="motion-safe:animate-float">
				<Box block={{ ...SLOT, z: HOVER }} tone="lit" />
			</g>
		</Art>
	);
}
