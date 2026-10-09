import { CARD, type Place } from "@/projects/explainer/components/week/layout";

// The team's week, alone and still: centred above the captions at 0.85 (1428 x 666), at
// x (1920 - 1428) / 2 = 246, y (900 - 666) / 2 = 117.
const SCALE = 0.85;
export const WEEK: Place = {
	x: (1920 - CARD.width * SCALE) / 2,
	y: Math.round((900 - CARD.height * SCALE) / 2),
	scale: SCALE,
};
