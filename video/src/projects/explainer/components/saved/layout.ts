import { HEADED } from "@/projects/explainer/components/week/heading";
import { CARD, COLUMNS, type Place } from "@/projects/explainer/components/week/layout";
import { type Format, SAFE } from "@/projects/explainer/format";

/**
 * The team's week, alone and still.
 *   landscape  centred above the captions at 0.85 (1428 x 666), at x (1920 - 1428) / 2 = 246,
 *              y (900 - 666) / 2 = 117.
 *   portrait   the same 768 x 784 card as the team scene's at full size, in the same place, its
 *              label above it (label.tsx), the two centred in the safe zone: x 140 + (800 -
 *              768) / 2 = 156, the label's top 260 + (980 - 72 - 784) / 2 = 322, so the card's
 *              394 and its foot 1178, with its 16 px entrance rise still clear of 1240.
 */
const SCALE = 0.85;
export const WEEK: Record<Format, Place> = {
	landscape: {
		x: (1920 - COLUMNS.landscape.width * SCALE) / 2,
		y: Math.round((900 - CARD.height * SCALE) / 2),
		scale: SCALE,
	},
	portrait: {
		x: SAFE.left + (SAFE.right - SAFE.left - COLUMNS.portrait.width) / 2,
		y: SAFE.top + (SAFE.bottom - SAFE.top - HEADED - CARD.height) / 2 + HEADED,
		scale: 1,
	},
};
