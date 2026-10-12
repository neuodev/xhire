import { type Format, FRAMES, useFormat } from "@/projects/explainer/format";
import { localized, pick } from "@/projects/explainer/language";

/**
 * Where the call scene's parts sit, in each format.
 *
 * Landscape (1920x1080): everything centred on y 450 and kept between x 140 and 1780. Reading
 * left to right: the shortlist column (where the screening scene left its profiles), the call,
 * then the CV it is checking.
 *
 *   140      660  708        1156  1204              1780
 *   | shortlist |48| call      |48| CV                |
 *
 * Portrait (1080x1920), inside the safe zone (x 140 to 940, y 260 to 1240): the shortlist first
 * fills the middle; on "بيعمله" it closes up to three rows on the right, the narrow call opens
 * on its left, and the CV opens across the full width under both, so each dot drops from the
 * call's voice straight down to the claim it checks.
 *
 *   x 140   388 420                 940
 *   y 304  | call |32| shortlist      |   rows 352 to 696, centred on the call's 524
 *          |      |  |                |
 *     744  |      |
 *     776  | CV                       |   32 under the call
 *    1196  |                          |
 *
 * That stack runs from 304 to 1196, centred on the safe zone's 750 with 44 to spare at each end.
 */

/** The space between the column, the call and the CV. */
const GAP = { landscape: 48, portrait: 32 };

/** The shortlist rows, the same size as the screening scene's landscape profiles. */
export const SHORTLIST = { width: 520, height: 104, pitch: 120, avatar: 64, mark: 24 };

/** The small call inside a row: the Xhire mark on ink and its voice. */
export const MINI = { disc: 40, mark: 16, bars: 5, bar: 4, gap: 3, height: 24 };

/** The call's interviewer disc and voice, the same in both formats. */
export const DISC = { size: 96, mark: 36 };
/** The call's voice, the same in both formats. */
export const WAVE = { bars: 9, bar: 10, gap: 8, height: 56 };

/** The voice's width: 9 bars of 10 px with 8 px gaps, 154 px. */
const WAVE_WIDTH = WAVE.bars * WAVE.bar + (WAVE.bars - 1) * WAVE.gap;

/** The CV's avatar and claim badges, the same in both formats. */
export const CV_PARTS = { avatar: 88, badge: 32 };

/** The padding inside both big cards. */
export const PAD = 32;

/** A big card's box in the frame; `divider` is measured from its top, the header centred above. */
type Box = { left: number; top: number; width: number; height: number; divider: number };

type Layout = {
	/**
	 * The shortlist column: its left once it has made room for the call; the x its middle sits
	 * on before that; and the y the rows centre on before and after they close up to three.
	 */
	column: { left: number; centred: number; before: number; after: number };
	/**
	 * The call card. Its header lays "Screening call" and the timer out in a row, or stacks them
	 * in a narrow card. Its disc, voice and question centres are measured from its top; the
	 * question breaks after `breakAfter` words, or stays on one line (null).
	 */
	call: Box & {
		header: "row" | "stack";
		disc: number;
		wave: number;
		question: { y: number; breakAfter: number | null };
	};
	/** The CV card, and its claims' centres from its top: the first, then `pitch` apart. */
	cv: Box & { claim: { first: number; pitch: number; height: number } };
	/**
	 * The blue line from the focused row to its call: where it starts and how long it is, and
	 * which end it grows from (the row's).
	 */
	link: { left: number; width: number; origin: "left" | "right" };
	/** Where each dot leaves Xhire's voice for its claim. */
	voice: { x: number; y: number };
};

/** Landscape: both cards 456 tall from y 222, centred on the rows' 450. */
const landscapeCall: Layout["call"] = {
	left: 140 + SHORTLIST.width + GAP.landscape,
	top: 222,
	width: 448,
	height: 456,
	divider: 152,
	header: "row",
	/** The disc sits level with the focused row: 222 + 228 = 450. */
	disc: 228,
	wave: 316,
	question: { y: 392, breakAfter: null },
};

/**
 * Portrait: the call is as narrow as the column leaves it (800 - 520 - 32 = 248) and 440 tall,
 * so its header stacks and its question takes two lines. From its top: header to the divider
 * at 96, the disc 116 to 212, the voice 228 to 284, the question's two lines (48 each) 308 to
 * 404, and 36 below.
 */
const portraitCall: Layout["call"] = {
	left: 140,
	top: 304,
	width: 940 - 140 - SHORTLIST.width - GAP.portrait,
	height: 440,
	divider: 96,
	header: "stack",
	disc: 164,
	wave: 256,
	question: { y: 356, breakAfter: 3 },
};

const ARABIC: Record<Format, Layout> = {
	landscape: {
		column: { left: 140, centred: 960, before: 450, after: 450 },
		call: landscapeCall,
		cv: {
			left: landscapeCall.left + landscapeCall.width + GAP.landscape,
			top: landscapeCall.top,
			width: 1780 - (landscapeCall.left + landscapeCall.width + GAP.landscape),
			height: landscapeCall.height,
			divider: landscapeCall.divider,
			claim: { first: 216, pitch: 84, height: 68 },
		},
		link: {
			left: 140 + SHORTLIST.width,
			width: GAP.landscape,
			origin: "left",
		},
		/**
		 * The voice's right end, 20 px on: the wave is centred in the call, so it ends 77 px right
		 * of the centre. x = 708 + 224 + 77 + 20 = 1029, y = 222 + 316 = 538.
		 */
		voice: {
			x: landscapeCall.left + landscapeCall.width / 2 + WAVE_WIDTH / 2 + 20,
			y: landscapeCall.top + landscapeCall.wave,
		},
	},
	portrait: {
		/**
		 * Five rows centred in the safe zone (540, 750) span 458 to 1042; three, centred on the
		 * call's middle (304 + 440 / 2 = 524), 352 to 696, at x 420 to 940.
		 */
		column: { left: 940 - SHORTLIST.width, centred: 540, before: 750, after: 524 },
		call: portraitCall,
		/**
		 * Full width, 32 under the call, 420 tall: down to 1196. The header (avatar 88) is centred
		 * above the divider at 136; the claims are centred at 190, 274 and 358, the last ending at
		 * 392, 28 above the card's bottom.
		 */
		cv: {
			left: 140,
			top: portraitCall.top + portraitCall.height + GAP.portrait,
			width: 800,
			height: 420,
			divider: 136,
			claim: { first: 190, pitch: 84, height: 68 },
		},
		/** From the row's left edge (420) to the call's right edge (388). */
		link: {
			left: portraitCall.left + portraitCall.width,
			width: GAP.portrait,
			origin: "right",
		},
		/**
		 * The voice's left end, 20 px on, above the badges at the CV's left so each dot drops
		 * nearly straight down: x = 140 + 124 - 77 - 20 = 167, y = 304 + 256 = 560.
		 */
		voice: {
			x: portraitCall.left + portraitCall.width / 2 - WAVE_WIDTH / 2 - 20,
			y: portraitCall.top + portraitCall.wave,
		},
	},
};

/**
 * English mirrors both formats across the frame, so the shortlist stays where the English
 * screening scene left its profiles (on the right): landscape reads the CV (x 140 to 716), the
 * call (764 to 1212), then the shortlist (1260 to 1780); portrait puts the call on the right
 * (692 to 940) and the shortlist on its left (140 to 660), the CV still across the full width.
 */
function mirrored({ layout, width }: { layout: Layout; width: number }): Layout {
	const left = ({ x, size }: { x: number; size: number }) => width - x - size;
	return {
		...layout,
		column: {
			...layout.column,
			left: left({ x: layout.column.left, size: SHORTLIST.width }),
			centred: width - layout.column.centred,
		},
		call: { ...layout.call, left: left({ x: layout.call.left, size: layout.call.width }) },
		cv: { ...layout.cv, left: left({ x: layout.cv.left, size: layout.cv.width }) },
		link: {
			left: left({ x: layout.link.left, size: layout.link.width }),
			width: layout.link.width,
			origin: layout.link.origin === "left" ? "right" : "left",
		},
		voice: { ...layout.voice, x: width - layout.voice.x },
	};
}

export const LAYOUT = localized((language): Record<Format, Layout> => {
	if (language === "ar") return ARABIC;
	return {
		landscape: mirrored({ layout: ARABIC.landscape, width: FRAMES.landscape.width }),
		portrait: mirrored({ layout: ARABIC.portrait, width: FRAMES.portrait.width }),
	};
});

export function useLayout(): Layout {
	return LAYOUT[useFormat()];
}

/**
 * The top of row `slot` in a column of `count` rows centred on `centre`. Centred on y 450, five
 * rows run from 158 to 742 and three from 278 to 622, the middle one at 398 in both.
 */
export function rowTop({
	slot,
	count,
	centre,
}: {
	slot: number;
	count: number;
	centre: number;
}): number {
	const height = (count - 1) * SHORTLIST.pitch + SHORTLIST.height;
	return centre - height / 2 + slot * SHORTLIST.pitch;
}

/**
 * The centre of claim `index`'s badge in the frame, at the claim's end: its left in Arabic, its
 * right in English. In Arabic landscape the first is at (1252, 438); in portrait at (188, 966).
 */
export function badge({ cv, index }: { cv: Layout["cv"]; index: number }): {
	x: number;
	y: number;
} {
	const inset = PAD + CV_PARTS.badge / 2;
	return {
		x: pick({ ar: cv.left + inset, en: cv.left + cv.width - inset }),
		y: cv.top + cv.claim.first + index * cv.claim.pitch,
	};
}
