import { type Format, FRAMES, useFormat } from "@/projects/explainer/format";
import { localized } from "@/projects/explainer/language";

/**
 * Where the screening scene's parts sit, in each format.
 *
 * Landscape (1920x1080) reads right to left: CVs stream in from the right edge, pass through
 * the lens, and leave on the left as profiles, with the count under the lens.
 *
 * Portrait (1080x1920) reads top to bottom inside the safe zone (format.ts, x 140 to 940 and
 * y 260 to 1240): the sources in an arc on top, the lens under them with CVs sliding in from
 * the right, the profiles stacking under the lens, and the count under the profiles.
 *
 *   y  288  source nodes (LinkedIn's top)
 *      440  ring's top, the lens centred at 606
 *      772  ring's bottom
 *      804  first profile row
 *     1060  count (once two rows are in), down to 1212 (152: 96 for the number, 8, 48)
 *
 * That stack is 288 to 1212, centred on 750, once two profile rows and every source have come in. Before then
 * the count sits higher, right under the rows that have arrived, the stack's top is the ring
 * until the sources come in above it, and the camera (camera.tsx) moves the whole stack so it
 * always stays centred on y 750.
 */

/** The lens's diameter. */
export const LENS_SIZE = 300;

/** The progress ring just outside the lens. */
export const RING = { gap: 12, stroke: 4 };

/** How far from the lens centre a connector stops: the ring's outer edge. */
export const REACH = LENS_SIZE / 2 + RING.gap + RING.stroke;

/** A source node: a white circle with its logo. */
export const NODE = { size: 96, icon: 44 };

export type Source = "github" | "linkedin" | "portfolio";

/** Source nodes in an arc above the lens, the first one Ahmed names on the right. */
export const SOURCES: Source[] = ["github", "linkedin", "portfolio"];

/** The dots that carry data along a connector into the lens. */
export const DOT = { radius: 5, interval: 10, travel: 20 };

/** A CV card in the stream (its size; where it enters is per format, below). */
export const CV = { width: 80, height: 104, icon: 32 };

/** A CV every `interval` frames, each taking `travel` frames to reach the lens centre. */
export const STREAM = { interval: 10, travel: 40 };

/** A profile row (its width is per format, below). */
export const ROW = { height: 104, avatar: 64, mark: 24 };

/** The space between the profile rows and the count under them, in portrait. */
const COUNT_GAP = 32;

type Point = { x: number; y: number };

type Layout = {
	/** The lens holding the Xhire mark: its centre. */
	lens: Point;
	/**
	 * Where the lens is introduced on "فبنينا إكس هاير": the mark drawing itself at `scale`
	 * times its working size (192 px tall at 2), before it glides to the lens.
	 */
	hero: Point & { scale: number };
	/** Each source node's centre. */
	nodes: Record<Source, Point>;
	/**
	 * Where a CV's centre enters, and the frames it fades in over (null: it slides in from off
	 * the frame, so it needs no fade).
	 */
	cv: { enter: number; fade: number | null };
	/**
	 * The profile rows' width, and the scale a new row starts at as it leaves the lens (small
	 * enough in portrait, 600 x 0.3 = 180, to stay hidden under the 300 lens at first).
	 */
	row: { width: number; scale: number };
	/**
	 * The column of profiles: the newest row's left and top; older ones step down by `pitch` and
	 * fade out while their bottom edge goes from `fadeFrom` to `fadeTo`.
	 */
	column: { x: number; top: number; pitch: number; fadeFrom: number; fadeTo: number };
	/**
	 * The count: its top with no profile row in yet, how far it steps down per row that comes in
	 * (0 in landscape, where it sits under the lens and the rows go to the side), and its width.
	 */
	counter: { top: number; step: number; width: number };
	/** Whether the camera keeps the growing stack centred (camera.tsx). */
	camera: boolean;
};

/**
 * English reads left to right, so everything placed by its x mirrors across the frame: in
 * landscape the CVs come in from the left edge, the lens sits at x 800, the profiles leave to
 * the right (their column from x 1260) and GitHub, named first, sits left of the lens; in
 * portrait the CVs slide in from the left and GitHub takes the arc's left end.
 */
function mirrored({ layout, width }: { layout: Layout; width: number }): Layout {
	const flip = <P extends Point>(point: P): P => ({ ...point, x: width - point.x });
	return {
		...layout,
		lens: flip(layout.lens),
		hero: flip(layout.hero),
		nodes: {
			github: flip(layout.nodes.github),
			linkedin: flip(layout.nodes.linkedin),
			portfolio: flip(layout.nodes.portfolio),
		},
		cv: { ...layout.cv, enter: width - layout.cv.enter },
		column: { ...layout.column, x: width - layout.column.x - layout.row.width },
	};
}

const ARABIC: Record<Format, Layout> = {
	landscape: {
		lens: { x: 1120, y: 420 },
		/**
		 * Centred in the frame above the captions, so the name lands as the brand's own moment
		 * before the lens gets to work.
		 */
		hero: { x: 960, y: 420, scale: 2 },
		nodes: {
			github: { x: 1300, y: 196 },
			linkedin: { x: 1120, y: 140 },
			portfolio: { x: 940, y: 196 },
		},
		/** Its centre past the right edge, fully off frame: 1920 + 80. */
		cv: { enter: 2000, fade: null },
		row: { width: 520, scale: 0.5 },
		/**
		 * The newest row sits level with the lens (420 - 104 / 2 = 368); older ones fade out above
		 * the captions.
		 */
		column: { x: 140, top: 368, pitch: 120, fadeFrom: 800, fadeTo: 860 },
		counter: { top: 616, step: 0, width: 800 },
		camera: false,
	},
	portrait: {
		lens: { x: 540, y: 606 },
		/**
		 * Centred in the safe zone: 750 on screen, which is 698 in the scene since the camera
		 * lowers the scene by 52 until the profiles and the sources come in (camera.tsx).
		 */
		hero: { x: 540, y: 698, scale: 2 },
		/**
		 * 270 from the lens centre (56 clear of the ring) at 55, 90 and 125 degrees above it:
		 * x 540 + 270 cos 55 = 695, y 606 - 270 sin 55 = 385. The portfolio's label on its left
		 * then ends at x 186, well inside the safe zone.
		 */
		nodes: {
			github: { x: 695, y: 385 },
			linkedin: { x: 540, y: 336 },
			portfolio: { x: 385, y: 385 },
		},
		/** Fading in 24 inside the safe zone's right edge: 940 - 24 - 80 / 2 = 876. */
		cv: { enter: 876, fade: 4 },
		row: { width: 600, scale: 0.3 },
		/**
		 * Centred under the lens (540 - 600 / 2 = 240), 32 below the ring (606 + 166 + 32 = 804).
		 * Two rows show (bottoms 908 and 1028); a third fades out as it steps down, gone by the
		 * time its bottom reaches 1052, short of the count at 1060.
		 */
		column: { x: 240, top: 804, pitch: 120, fadeFrom: 1028, fadeTo: 1052 },
		/**
		 * Right under the ring with no row in; each row moves it down by its pitch plus a little,
		 * so two rows put it 32 under the second one: 804 + 2 x 128 = 1060 = 1028 + 32.
		 */
		counter: { top: 804, step: 120 + COUNT_GAP / 2, width: 800 },
		camera: true,
	},
};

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

/** How many profile rows the count steps down for; later rows take the place of the oldest. */
export const ROOM = 2;

/** The count's total, and the size of the check beside it once every applicant is read. */
export const COUNTER = { check: 56, total: 300 };
