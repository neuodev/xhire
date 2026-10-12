import { type Format, SAFE } from "@/projects/explainer/format";

type Area = { left: number; top: number; width: number; height: number; shift: number };

/**
 * The area where one reveal shows at a time, and how far a reveal slides in or out.
 *   landscape  centred in the frame above the captions; reveals slide in from the right and
 *              out to the left, so they read right to left.
 *   portrait   the safe zone; reveals rise in from below and out to the top, the way a phone
 *              scrolls. A reveal's content keeps at least 64 px from the zone's top and bottom
 *              (the tallest, the code card, is about 760 of 980), so the slide never crosses it.
 */
export const AREA: Record<Format, Area> = {
	landscape: { left: 480, top: 140, width: 960, height: 720, shift: 64 },
	portrait: {
		left: SAFE.left,
		top: SAFE.top,
		width: SAFE.right - SAFE.left,
		height: SAFE.bottom - SAFE.top,
		shift: 64,
	},
};

/** The code card's width: in portrait 760, 20 px inside each side of the safe zone. */
export const CODE_WIDTH: Record<Format, number> = { landscape: 960, portrait: 760 };
