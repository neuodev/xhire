import { interpolate } from "remotion";
import {
	LINE,
	onScreen,
	type Place,
	place,
	type View,
	type Winding,
	wound,
} from "@/projects/explainer/components/line/layout";
import { clamp } from "@/projects/explainer/components/motion";
import type { Format } from "@/projects/explainer/format";
import {
	across,
	currentLanguage,
	type Language,
	leftOf,
	localized,
} from "@/projects/explainer/language";

/**
 * The calls scene in two shapes.
 *   landscape: read right to left, the call card on the right and the line of 300 queuing for
 *     it from its left edge, running off the frame.
 *   portrait: stacked in the safe zone (x 140 to 940, y 260 to 1240), the count over the card
 *     and the front of the line wound into two rows under it, its tail fading out.
 */

type Box = { x: number; y: number; width: number; height: number };

type Layout = {
	/**
	 * The card. In landscape its seat sits on the line's centre line, so a person glides
	 * straight across into it.
	 */
	card: Box;
	/** The top band of the card, with its "screening call" label and phone, over a hairline. */
	header: number;
	/** The seat: an empty dashed circle until someone sits in it, at a larger size than in line. */
	seat: { x: number; y: number; radius: number; avatar: number };
	/** The voice, under the seat, and the call's clock near the card's bottom. */
	wave: { y: number; height: number };
	/** The call's clock near the card's bottom. */
	clock: { bottom: number };
	/** The count of those called, over the card: its number's type and where it lines up. */
	count: { type: "heading-md" | "heading-lg"; align: "flex-start" | "flex-end" | "center" };
};

/** Landscape, unchanged from the first cut: the card 170 px above the line's centre line. */
const LANDSCAPE_CARD: Box = { x: 1430, y: LINE.y - 170, width: 380, height: 480 };

/**
 * Portrait, from the top of the safe zone down, 920 px in all, so 30 px clear above and below:
 *   count  290 to 402   (heading-lg number 80 + "called" 32)
 *   gap    32
 *   card   434 to 954   (420 x 520, a little larger than landscape's 380 x 480, centred on 540)
 *   gap    64
 *   line   1018 to 1210 (two rows of 88 px avatars, 104 px apart, centres at 1062 and 1166)
 */
const PORTRAIT_CARD: Box = { x: 540 - 210, y: 434, width: 420, height: 520 };

/**
 * Landscape mirrored for English: the card on the left (x 110 to 490), the line queuing from
 * its right edge, and the count lined up with the card's left edge, where the reader starts.
 */
function landscape(language: Language): Layout {
	const card = {
		...LANDSCAPE_CARD,
		x: leftOf({ language, left: LANDSCAPE_CARD.x, size: LANDSCAPE_CARD.width, width: 1920 }),
	};
	return {
		card,
		header: 88,
		seat: { x: card.x + card.width / 2, y: LINE.y, radius: 56, avatar: 104 },
		wave: { y: LINE.y + 120, height: 56 },
		clock: { bottom: card.y + card.height - 40 },
		count: { type: "heading-md", align: language === "ar" ? "flex-end" : "flex-start" },
	};
}

export const LAYOUT = localized(
	(language): Record<Format, Layout> => ({
		landscape: landscape(language),
		// The card's insides kept in landscape's proportions, scaled by 520 / 480: the seat 186 px
		// down (620), the voice 132 px under it (752), the clock 44 px off the bottom (910).
		portrait: {
			card: PORTRAIT_CARD,
			header: 88,
			seat: { x: 540, y: PORTRAIT_CARD.y + 186, radius: 60, avatar: 112 },
			wave: { y: PORTRAIT_CARD.y + 186 + 132, height: 60 },
			clock: { bottom: PORTRAIT_CARD.y + PORTRAIT_CARD.height - 44 },
			count: { type: "heading-lg", align: "center" },
		},
	}),
);

/** Landscape: the line holds still with its front 140 px left of the card, at x 1290. */
export const view: View = { anchor: LANDSCAPE_CARD.x - 140, focus: 0, scale: 1 };

/**
 * Portrait: the line wound 7 wide, so its rows span 6 x 104 + 88 = 712 px, centred on 540:
 * its left column at x 540 - 3 x 104 = 228 and the front (position 0) at the right end of the
 * top row, x 852, y 1062.
 */
const WINDING: Winding = { columns: 7, pitch: LINE.spacing };
/** The portrait line's left column, x 228, and its top row, y 1062. */
const WOUND = { left: 540 - 3 * LINE.spacing, top: 1062 };

/**
 * The portrait places shown, two rows of 7: from the 10th back the tail fades, so it reads as
 * a line carrying on rather than one that ends. Anyone further back stands on along the second
 * row, unseen, and fades in as they move up into its last place. They are gone by 0.4 of a
 * place past it, while still inside the safe zone: 852 + 0.4 x 104 + 44 = 938, under 940.
 * Example: place 9 shows at 1, 10 at 0.8, 13 at 0.2; position 13.2 stands 21 px right of
 * place 13 at 0.1.
 */
const LAST = 13;
/** Where someone past the last place is gone: 0.4 of a place past it. */
const GONE = LAST + 0.4;

/**
 * The people drawn: the 3 who are called and enough behind them to run off the frame's left
 * in landscape, or fill the two rows in portrait.
 */
export const DRAWN = 20;

/**
 * Where someone at line `position` (fractional while moving up) stands: their place on screen,
 * their centre line, and how much of them shows.
 */
export type Standing = { spot: Place; y: number; shown: number };

export function standing({ format, position }: { format: Format; position: number }): Standing {
	if (format === "landscape") return { spot: place({ view, position }), y: LINE.y, shown: 1 };
	const point = wound({ position: Math.min(position, LAST), winding: WINDING });
	// Past the last place, on along the second row, which runs left to right.
	const beyond = Math.max(position - LAST, 0) * WINDING.pitch;

	// English mirrors the rows across the frame: the front at the left end of the top row.
	const x = across({ language: currentLanguage(), x: WOUND.left + point.x + beyond, width: 1080 });

	return {
		spot: { x, size: LINE.avatar },
		y: WOUND.top + point.y,
		shown: interpolate(position, [LAST - 4, LAST, GONE], [1, 0.2, 0], clamp),
	};
}

/** Whether someone standing there is drawn at all. */
export function seen({ spot, shown }: Standing): boolean {
	return shown > 0 && onScreen(spot);
}
