import { type Format, FRAMES } from "@/projects/explainer/format";
import { localized } from "@/projects/explainer/language";

/**
 * Where the scene's parts sit, in px, for each format. Submissions travel one lane from the
 * queue, through the gate, to the column of passed work:
 *   landscape  right to left across the 1920x1080 frame, the column on the left
 *   portrait   top to bottom down the 1080x1920 frame, the column under the gate; the camera
 *              (path.ts) keeps whatever is on screen centred in the safe zone
 */

/** Every submission card, in the queue, the gate and the column alike. */
export const CARD = { width: 440, height: 128 };

type Point = { x: number; y: number };

type Lane = {
	/** The gate's centre, where every card stands for its verdict. */
	gate: Point;
	/** The queue's front card, and how far each card behind it steps (up and to the right). */
	deck: Point & { step: Point };
	/**
	 * How far from its queue place a card starts, and whether it fades in on the way. In
	 * landscape it starts outside the frame, so it needs no fade; in portrait nothing may leave
	 * the safe zone, so it drops in from just above its place as it fades in.
	 */
	entry: Point & { fade: boolean };
	/** Where a passed card lands in the column; the cards already there make room for it. */
	land: Point;
	/**
	 * The distance between two column cards' centres, and the lowest a card's bottom edge may
	 * reach before the column grows upwards instead (path.ts).
	 */
	column: { pitch: number; bottom: number };
	/** How far a flagged card falls, across the lane, before it has faded out. */
	fall: Point;
};

/**
 * Portrait: the lane runs down the frame's middle, x 540. The gate's frame is 192 high (the
 * card and 32 px of air above and below) with its 56 px tab half above it, so it reaches
 * 124 px above its centre and 96 px below. Around it, 40 px of air on either side:
 *   the queue's front card: its bottom edge 40 px above the tab, so 124 + 40 + 64 = 228 above
 *   the column's first card: its top edge 40 px below the gate, so 96 + 40 + 64 = 200 below
 * The gate's own height here is nominal: the camera moves the whole lane to centre it.
 */
const PORTRAIT_GATE = { x: 540, y: 750 };

/**
 * English mirrors both lanes across the frame: in landscape the queue sits on the left (its
 * front at x 370, the cards behind stepping up and to the left), cards enter from the left
 * edge, pass the gate at 950 and land in the column on the right (1600); in portrait the poor
 * card falls out to the right.
 */
function mirrored({ lane, width }: { lane: Lane; width: number }): Lane {
	return {
		gate: { ...lane.gate, x: width - lane.gate.x },
		deck: {
			x: width - lane.deck.x,
			y: lane.deck.y,
			step: { ...lane.deck.step, x: -lane.deck.step.x },
		},
		entry: { ...lane.entry, x: -lane.entry.x },
		land: { ...lane.land, x: width - lane.land.x },
		column: lane.column,
		fall: { ...lane.fall, x: -lane.fall.x },
	};
}

const ARABIC: Record<Format, Lane> = {
	landscape: {
		gate: { x: 970, y: 440 },
		deck: { x: 1550, y: 440, step: { x: 10, y: -10 } },
		entry: { x: 600, y: 0, fade: false },
		land: { x: 320, y: 440 },
		column: { pitch: 144, bottom: 860 },
		fall: { x: 0, y: 300 },
	},
	portrait: {
		gate: PORTRAIT_GATE,
		deck: { x: PORTRAIT_GATE.x, y: PORTRAIT_GATE.y - 228, step: { x: 10, y: -10 } },
		entry: { x: 0, y: -40, fade: true },
		land: { x: PORTRAIT_GATE.x, y: PORTRAIT_GATE.y + 200 },
		/**
		 * The column only grows downwards: with three passed cards it reaches 200 + 2 x 144 + 64
		 * = 552 below the gate, which the camera still fits in the safe zone.
		 */
		column: { pitch: 144, bottom: Number.POSITIVE_INFINITY },
		/**
		 * Down the lane is where passed work goes, so poor work falls out sideways: to the left
		 * as its tilt tips it, gone by the time it has moved 150 px. Its left edge starts at
		 * 540 - 220 = 320 and ends near 320 - 150 - 8 (the tilt) = 162, inside x 140.
		 */
		fall: { x: -150, y: 60 },
	},
};

export const LANES = localized((language): Record<Format, Lane> => {
	if (language === "ar") return ARABIC;
	return {
		landscape: mirrored({ lane: ARABIC.landscape, width: FRAMES.landscape.width }),
		portrait: mirrored({ lane: ARABIC.portrait, width: FRAMES.portrait.width }),
	};
});

/**
 * The gate: the air round a card inside its frame, the length and stroke of each corner
 * bracket, its tab's height, and how many frames the frame stays lit after a verdict.
 */
export const GATE = { pad: 32, corner: 48, stroke: 4, tab: 56, glow: 14 };

/** The scan line's reach to either side of the gate's centre, and its height. */
export const SCAN = { reach: 220, height: 160 };
