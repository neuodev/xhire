import { interpolate } from "remotion";
import {
	LINE,
	type Point,
	type View,
	type Winding,
	wound,
} from "@/projects/explainer/components/line/layout";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { BEST, beats, PICKED } from "@/projects/explainer/components/picked/beats";
import { FRAMES, SAFE, SAFE_CENTRE } from "@/projects/explainer/format";
import { currentLanguage, localized, across as mirror } from "@/projects/explainer/language";
import { space } from "@/shared/theme";

/**
 * One camera move: from frame `at`, over `frames`, a glide from wherever the last move left
 * the camera to `view`.
 */
type Shot<V> = { at: number; frames: number; view: V };

// Landscape: the camera runs along the one row of the line.

/**
 * The opening: the front of the line on the right, big enough for faces to read, with the 12
 * the team met from x 1600 to 1600 - 11 x 104 x 0.62 = 890 and the rest running off the left.
 */
const opening: View = { anchor: 1600, focus: 0, scale: 0.62 };

/** Views are written for Arabic; English mirrors the line itself (line/layout.ts). */
const shots = localized((): Shot<View>[] => [
	// "اخترنا": in on the one picked, centred, with the others the team met still on the right.
	{ at: beats.chose, frames: 24, view: { anchor: 960, focus: PICKED * LINE.spacing, scale: 1.1 } },
	// "وأحسن واحد": far back along the line to the best one, just left of centre so the three
	// behind them and the line's end show.
	{ at: beats.best, frames: 24, view: { anchor: 900, focus: BEST * LINE.spacing, scale: 1.15 } },
]);

/** How far a move has come at `frame`, 0 to 1, slow in and slow out. */
function along({ shot, frame }: { shot: { at: number; frames: number }; frame: number }) {
	return interpolate(frame, [shot.at, shot.at + shot.frames], [0, 1], { ...clamp, easing: glide });
}

function toward({ from, shot, frame }: { from: View; shot: Shot<View>; frame: number }): View {
	const moved = along({ shot, frame });

	return {
		anchor: interpolate(moved, [0, 1], [from.anchor, shot.view.anchor]),
		focus: interpolate(moved, [0, 1], [from.focus, shot.view.focus]),
		scale: interpolate(moved, [0, 1], [from.scale, shot.view.scale]),
	};
}

/** Where the landscape camera is at `frame`: every move up to then applied in turn. */
export function camera(frame: number): View {
	return shots.reduce<View>((from, shot) => toward({ from, shot, frame }), opening);
}

/**
 * Portrait: the line wound 5 wide (line/layout.ts), front at the top right, and a camera that
 * moves over it in two dimensions. On each axis the point `focus` of the wound line (px at
 * scale 1, from its left column and front row) sits at screen position `anchor`, and
 * everything is drawn `scale` times its size.
 */
type Axis = { anchor: number; focus: number };
export type Lens = { x: Axis; y: Axis; scale: number };

/**
 * 124 px apart at scale 1: an 88 px avatar's ring reaches 88 x 29 / 48 = 53 px from its centre,
 * so two neighbours' rings keep 124 - 2 x 53 = 18 px between them at any scale.
 */
const WINDING: Winding = { columns: 5, pitch: 124 };
const RING = (LINE.avatar * 29) / 48;

/**
 * Every settled shot fills the safe zone's width but for 24 px each side (window.ts fades
 * anything closer to the edge): 800 - 2 x 24 = 752 px from the leftmost ring to the rightmost.
 */
const FILL = SAFE.right - SAFE.left - 2 * 24;

/**
 * The scale at which `columns` side by side fill it.
 * Example: all 5 at (4 x 124 + 2 x 53) x 1.25 = 752, 110 px avatars; 3 at 2.12, 187 px.
 */
function fit(columns: number): number {
	return FILL / ((columns - 1) * WINDING.pitch + 2 * RING);
}
const WIDE = fit(5);
const CLOSE = fit(3);

/** The point of the wound line where someone stands. */
function spotOf(position: number): Point {
	return wound({ position, winding: WINDING });
}

/**
 * The tag under the best one, which their shot leaves room for (tag.tsx): its height, the gap
 * over it, and a width a little over its real 235 px, for the window to fade it in time.
 */
export const TAG = { width: 240, height: 88, gap: space("xs") };

/**
 * The opening: the whole width, its 5 columns centred on x 540, and 6 rows centred on y 750,
 * (5 x 124 + 2 x 53) x 1.25 = 907 px tall, 37 px clear of the safe zone's top and bottom. The
 * 7th row back would cross the bottom, so it, and all behind it, stay out of sight.
 */
const OPENING: Lens = {
	x: { anchor: SAFE_CENTRE.x, focus: 2 * WINDING.pitch },
	y: { anchor: SAFE_CENTRE.y, focus: 2.5 * WINDING.pitch },
	scale: WIDE,
};

/**
 * "اخترنا": close on the one picked, in the third row, fourth column, centred at x 540, y 750,
 * with a column and a row on each side: 3 columns fill the width, 3 rows sit 114 px clear of
 * the top and bottom. Those the team met fill the row above and the column on the right.
 */
const ON_PICKED: Lens = {
	x: { anchor: SAFE_CENTRE.x, focus: spotOf(PICKED).x },
	y: { anchor: SAFE_CENTRE.y, focus: spotOf(PICKED).y },
	scale: CLOSE,
};

/**
 * "وأحسن واحد": close on the best one, second in the last row, centred at x 540 between the one
 * before them and one of the three behind. Under them the line ends and their tag goes; the two
 * rows above, them and the tag sit centred on y 750 as one block:
 *   top    y - 2 x 263 - 113 (two rows up, to the ring's edge)
 *   bottom y + 113 + 16 + 88 (the ring, the gap, the tag)
 * so y = 750 + 263 - (16 + 88) / 2 = 961.
 */
const ROW = WINDING.pitch * CLOSE;
const ON_BEST: Lens = {
	x: { anchor: SAFE_CENTRE.x, focus: spotOf(BEST).x },
	y: { anchor: SAFE_CENTRE.y + ROW - (TAG.gap + TAG.height) / 2, focus: spotOf(BEST).y },
	scale: CLOSE,
};

/**
 * One axis of a zoom from `from` to `to` that stays put at one point on screen, so the rest
 * spreads from it or gathers to it in straight lines. That point, `anchor`, shows the same
 * spot of the line, `focus`, at both ends, and so at every scale between.
 * Example: from the opening to the one picked, on x, the right edge of the line's rings
 * (4 x 124 + 53 = 549) shows at x 916 at both scales; zooming about it keeps the right column
 * pinned 24 px inside the safe zone while the left two slide out, so no side is ever blank.
 */
function about({ from, to }: { from: Axis & { scale: number }; to: Axis & { scale: number } }) {
	const focus =
		(to.anchor - from.anchor + from.focus * from.scale - to.focus * to.scale) /
		(from.scale - to.scale);
	return { anchor: from.anchor + (focus - from.focus) * from.scale, focus };
}

function axisOf({ lens, axis }: { lens: Lens; axis: "x" | "y" }) {
	return { ...lens[axis], scale: lens.scale };
}

/** The move on "اخترنا": a zoom into the one picked, still about one point on each axis. */
function closing(moved: number): Lens {
	return {
		x: about({
			from: axisOf({ lens: OPENING, axis: "x" }),
			to: axisOf({ lens: ON_PICKED, axis: "x" }),
		}),
		y: about({
			from: axisOf({ lens: OPENING, axis: "y" }),
			to: axisOf({ lens: ON_PICKED, axis: "y" }),
		}),
		scale: interpolate(moved, [0, 1], [WIDE, CLOSE]),
	};
}

/**
 * The whole line in one shot: all 60 rows of 5, from the front (row 0) to the end (row 59),
 * fitted to the safe zone's height but for 24 px each end, centred on its middle:
 * (59 x 124 + 2 x 53) x 0.1256 = 932 px tall, 11 px avatars. Both the one picked (row 2, still
 * in its amber ring) and the best one (row 59) show at once, so the viewer sees how far apart
 * they stand before the camera goes in.
 */
const ROWS = Math.ceil(LINE.total / WINDING.columns);
const FAR = (SAFE.bottom - SAFE.top - 2 * 24) / ((ROWS - 1) * WINDING.pitch + 2 * RING);
const OVERVIEW: Lens = {
	x: { anchor: SAFE_CENTRE.x, focus: 2 * WINDING.pitch },
	y: { anchor: SAFE_CENTRE.y, focus: ((ROWS - 1) / 2) * WINDING.pitch },
	scale: FAR,
};

/**
 * The flight on "وأحسن واحد", in frames: out to the whole line, a hold there, then in to the
 * best one. Each leg zooms about one fixed point of the screen (about()), so the one picked
 * stays in view while the line gathers round it, and the best one stays in view while it
 * spreads out again; nothing ever rushes past. The scale moves evenly in log space, so the
 * zoom reads at one steady pace though it spans 17 times.
 * Example: halfway out, the scale is sqrt(2.12 x 0.1256) = 0.52, a third of the way from
 * close to whole as the eye feels it, not 1.12 as an even step in scale would give.
 */
export const FLIGHT = { out: 14, hold: 6, in: 16 };

/** The frame the flight has landed on the best one. */
export function landed(): number {
	return beats.best + FLIGHT.out + FLIGHT.hold + FLIGHT.in;
}

type Leg = { from: Lens; to: Lens; moved: number };

function leg({ from, to, moved }: Leg): Lens {
	return {
		x: about({ from: axisOf({ lens: from, axis: "x" }), to: axisOf({ lens: to, axis: "x" }) }),
		y: about({ from: axisOf({ lens: from, axis: "y" }), to: axisOf({ lens: to, axis: "y" }) }),
		scale: Math.exp(interpolate(moved, [0, 1], [Math.log(from.scale), Math.log(to.scale)])),
	};
}

function travelling(frame: number): Lens {
	const back = beats.best + FLIGHT.out + FLIGHT.hold;
	if (frame < back) {
		const moved = along({ shot: { at: beats.best, frames: FLIGHT.out }, frame });
		return leg({ from: ON_PICKED, to: OVERVIEW, moved });
	}
	const moved = along({ shot: { at: back, frames: FLIGHT.in }, frame });
	return leg({ from: OVERVIEW, to: ON_BEST, moved });
}

/** Where the portrait camera is at `frame`. */
export function lens(frame: number): Lens {
	if (frame < beats.best) return closing(along({ shot: { at: beats.chose, frames: 24 }, frame }));
	return travelling(frame);
}

/**
 * Where someone stands on screen under the portrait camera, and how big they are drawn. Lenses
 * are written for Arabic, the front at the top right; English mirrors the result across the
 * frame, so its front is at the top left.
 */
export function through({ view, position }: { view: Lens; position: number }) {
	const spot = spotOf(position);

	return {
		x: mirror({
			language: currentLanguage(),
			x: view.x.anchor + (spot.x - view.x.focus) * view.scale,
			width: FRAMES.portrait.width,
		}),
		y: view.y.anchor + (spot.y - view.y.focus) * view.scale,
		size: LINE.avatar * view.scale,
	};
}
