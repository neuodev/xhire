import { random } from "remotion";
import { beats } from "@/projects/explainer/components/sea/beats";
import { type Format, FRAMES, SAFE_CENTRE } from "@/projects/explainer/format";
import { localized, translated } from "@/projects/explainer/language";

/**
 * One applicant's bundle, in its own units: px on screen at the bundle's natural size.
 * The CV sits on the right (x 60 to 420), its GitHub card above its portfolio card on the left
 * (x -420 to 20), and up to three more CV pages peek out behind the CV, each `page` further up
 * and to the right. So a full bundle reaches from x -420 to 462 and from y -282 to 240.
 */
export const BUNDLE = { page: 14, pages: 3 };

/**
 * How a bundle's three parts are arranged, as an SVG transform on each, from the drawing above.
 *   landscape  as drawn: GitHub over portfolio on the left, the CV on the right. English reads
 *              the CV first from the left: the CV moves 480 left (x -420 to -60, its pages
 *              fanning to -18) and GitHub and the portfolio 440 right (x 20 to 460), so the
 *              bundle still spans about x -420 to 462.
 *   portrait   stacked in the order Ahmed names them, centred on x 0, 24 px apart: the CV on top
 *              (its first page x -180 to 180, y -463 to 17, its pages fanning up to y -505),
 *              then GitHub (x -220 to 220, y 41 to 261), then the portfolio (y 285 to 505).
 *              So the CV moves by (-180 - 60, -463 + 240) = (-240, -223), GitHub by
 *              (-220 + 420, 41 + 240) = (200, 281) and the portfolio by (200, 285 - 20) = (200, 265).
 */
type Parts = { cv: string; github: string; portfolio: string };

const STACKED: Parts = {
	cv: "translate(-240 -223)",
	github: "translate(200 281)",
	portfolio: "translate(200 265)",
};

export const PARTS = translated<Record<Format, Parts>>({
	ar: {
		landscape: { cv: "translate(0 0)", github: "translate(0 0)", portfolio: "translate(0 0)" },
		portrait: STACKED,
	},
	en: {
		landscape: {
			cv: "translate(-480 0)",
			github: "translate(440 0)",
			portfolio: "translate(440 0)",
		},
		portrait: STACKED,
	},
});

/**
 * The rectangle every part of a bundle stays within, in its own units, and the farthest its
 * corner lies from its centre, used to tell whether any of a bundle can be on screen.
 *   landscape  x -420 to 462, y -282 to 240; the corner (462, -282) lies 541 away.
 *   portrait   x -220 to 222, y -505 to 505; the corner (222, -505) lies 552 away.
 */
export const EXTENT: Record<Format, { left: number; right: number; top: number; bottom: number }> =
	{
		landscape: { left: -420, right: 462, top: -282, bottom: 240 },
		portrait: { left: -220, right: 222, top: -505, bottom: 505 },
	};

function reach(format: Format): number {
	const { left, right, top, bottom } = EXTENT[format];
	return Math.hypot(Math.max(-left, right), Math.max(-top, bottom));
}

/** The heap of one format, in screen px with the camera all the way out. */
type Heap = {
	/** The frame's size, and the lowest y any of the heap shows at. */
	frame: { width: number; height: number };
	/** The lowest y any of the heap shows at. */
	bottom: number;
	/** A CSS mask over the heap, from the top of the frame down (see HEAPS). */
	mask: string;
	/** A bundle's size in the heap, as a share of its natural size. */
	size: number;
	/** The grid of bundles, one per applicant: `cols` by `rows` cells between these edges. */
	grid: { cols: number; rows: number; left: number; right: number; top: number; bottom: number };
	/** How a bundle rises into place (see `rise` below). */
	rise: { start: number; spread: number; frames: number; pace: number; first: number };
	/** The applicant the camera dives into: the one whose spot lies nearest `near`. */
	near: { x: number; y: number };
	/** Where the camera brings that bundle when it is all the way in, and how large. */
	close: { x: number; y: number; scale: number };
};

/**
 * Landscape: at 0.16 a bundle is 141 by 84 px, small enough for 300 of them to fill the frame,
 * large enough to still read as a CV, a GitHub card and a portfolio. The grid is 20 columns by
 * 15 rows spilling past the sides and the top of the frame and down to the caption strip
 * (y 900), where the heap fades out over 60 px, so cards sink into the canvas instead of being
 * cut on a hard line. A cell is 99 by 60 px, smaller than a bundle, so neighbours always
 * overlap. A bundle starts out of sight below the strip, its centre at y 1000 to 1160 (a heap
 * bundle reaches at most 87 px from its centre). The focus lies a little right of the heap's
 * middle; all the way in, at 1.25, it reaches from x -525 to 578 and y -352 to 300 around its
 * centre, so a centre at (934, 476) puts it in the middle of the frame above the strip (x 409
 * to 1512, y 124 to 776).
 *
 * Portrait: the sea is endless, so the heap fills the whole frame, past every edge; only the
 * cards the camera dives into and the count keep to the safe zone. The stacked bundle is 442
 * by 1010; at 0.18 it is 80 by 182 px. 20 columns by 15 rows of cells 57 by 132 px, again
 * smaller than a bundle and about its shape, run from beyond the sides and the top to beyond
 * the bottom, with no mask: the captions sit on it as plain text. A bundle starts out of sight below the frame, its centre at y 2020 to 2180 (it reaches 91 px),
 * and rises faster than in landscape (190 px a frame) since it has farther to go: a top-row
 * bundle 2150 px below its spot takes 7 + 2150 / 190 = 18.3 frames, so even the last of them
 * starts after frame 0. All the way in, at 0.9, the focus is 398 by 909 px; centred on the
 * safe zone's middle (540, 750) it spans x 341 to 740 and y 296 to 1205, inside the safe zone
 * (x 140 to 940, y 260 to 1240).
 */
export const HEAPS: Record<Format, Heap> = {
	landscape: {
		frame: FRAMES.landscape,
		bottom: 900,
		mask: "linear-gradient(to bottom, black 840px, transparent 900px)",
		size: 0.16,
		grid: { cols: 20, rows: 15, left: -30, right: 1950, top: -20, bottom: 880 },
		rise: { start: 1000, spread: 160, frames: 7, pace: 100, first: 10 },
		near: { x: 1000, y: 430 },
		close: { x: 934, y: 476, scale: 1.25 },
	},
	portrait: {
		frame: FRAMES.portrait,
		bottom: FRAMES.portrait.height,
		mask: "none",
		size: 0.18,
		grid: { cols: 20, rows: 15, left: -30, right: 1110, top: -20, bottom: 1960 },
		rise: { start: 2020, spread: 160, frames: 7, pace: 190, first: 10 },
		near: { x: SAFE_CENTRE.x, y: 720 },
		close: { x: SAFE_CENTRE.x, y: SAFE_CENTRE.y, scale: 0.9 },
	},
};

/** The farthest a bundle's corner lies from its centre, by format. */
export const REACH: Record<Format, number> = {
	landscape: reach("landscape"),
	portrait: reach("portrait"),
};

/**
 * How far a bundle may sit from the centre of its cell, as a share of the cell (0.35 of 99 px
 * is up to 35 px), and how far it may turn, in degrees. Enough that no rows or columns show,
 * little enough that the heap reads as calm.
 */
const JITTER = 0.35;
/** How far a bundle may turn, in degrees. */
const TILT = 6;

/** One applicant per cell: 20 x 15 = 300 in both formats. */
export const APPLICANTS = 300;

/** The focus's tilt is set small, so the camera only has to turn 2 degrees to show it straight. */
const FOCUS_TILT = -2;

export type Look = {
	seed: string;
	/** GitHub user and portfolio domain. */
	name: string;
	repo: string;
	/** CV pages behind the first one, 0 to 3. */
	pages: number;
	shade: 0 | 1 | 2;
	/** Which of the three shared activity grids the GitHub card shows. */
	activity: 0 | 1 | 2;
};

export type Spot = {
	id: string;
	/** The bundle's centre and tilt in the heap, in screen px and degrees. */
	x: number;
	y: number;
	tilt: number;
	/** How it rises: from y `from` below the frame, starting at frame `at`, for `travel` frames. */
	from: number;
	at: number;
	travel: number;
	look: Look;
};

const NAMES = [
	"omar",
	"galal",
	"nader",
	"karim",
	"youssef",
	"mazen",
	"ali",
	"hamza",
	"ziad",
	"hazem",
	"tarek",
	"hesham",
];
const REPOS = ["api-gateway", "payments", "search", "ledger", "infra"];
const SHADES = [0, 1, 2] as const;

/** A value between -1 and 1 that is the same on every render. */
function jitter(seed: string): number {
	return random(seed) * 2 - 1;
}

function pick<T>({ items, seed }: { items: readonly T[]; seed: string }): T {
	const item = items.at(Math.floor(random(seed) * items.length));
	if (item === undefined) throw new Error(`no item picked for ${seed}`);
	return item;
}

function look(id: string): Look {
	return {
		seed: id,
		name: pick({ items: NAMES, seed: `${id}-name` }),
		repo: pick({ items: REPOS, seed: `${id}-repo` }),
		pages: Math.floor(random(`${id}-pages`) * (BUNDLE.pages + 1)),
		shade: pick({ items: SHADES, seed: `${id}-shade` }),
		activity: pick({ items: SHADES, seed: `${id}-activity` }),
	};
}

type Rise = { from: number; at: number; travel: number };

/**
 * How a bundle at `y` in row `row` rises. It starts out of sight below the heap, at y `start`
 * to `start + spread`, and rises straight up to its spot. The farther it has to go, the longer
 * it takes, so all of them move at about the same speed: `frames` plus one frame per `pace` px.
 * Bundles settle row by row, bottom row first, so the heap fills the frame from the bottom up
 * like a tide: with `beats.rise.to` at 20, the bottom row settles at frames 10 to 10.7, the top
 * row at 19.3 to 20. For example a landscape top-row bundle at y 10 settling at 20 from y 1100
 * travels 1090 px in 7 + 1090 / 100 = 17.9 frames, so it starts at frame 20 - 17.9 = 2.1.
 */
function rise({ row, y, id, heap }: { row: number; y: number; id: string; heap: Heap }): Rise {
	const fromBottom = heap.grid.rows - 1 - row;
	const span = beats.rise.to - heap.rise.first;
	const settle = heap.rise.first + ((fromBottom + random(`${id}-settle`)) / heap.grid.rows) * span;
	const from = heap.rise.start + random(`${id}-from`) * heap.rise.spread;
	const travel = heap.rise.frames + (from - y) / heap.rise.pace;
	return { from, at: settle - travel, travel };
}

function place({ col, row, heap }: { col: number; row: number; heap: Heap }): Spot {
	const id = `${col}-${row}`;
	const { grid } = heap;
	const cell = {
		width: (grid.right - grid.left) / grid.cols,
		height: (grid.bottom - grid.top) / grid.rows,
	};
	const y = grid.top + (row + 0.5 + jitter(`${id}-y`) * JITTER) * cell.height;
	return {
		id,
		x: grid.left + (col + 0.5 + jitter(`${id}-x`) * JITTER) * cell.width,
		y,
		tilt: jitter(`${id}-tilt`) * TILT,
		...rise({ row, y, id, heap }),
		look: look(id),
	};
}

type Cast = { focus: Spot; others: Spot[] };

/**
 * The heap's applicants in one format. The focus is a real spot of the heap, kept where it is,
 * drawn with all three CV pages behind its first one. The others are in the order they are
 * drawn: the later one settles, the higher it lies in the heap; the focus is drawn after all of
 * them, on top.
 */
function cast(format: Format): Cast {
	const heap = HEAPS[format];
	const placed = Array.from({ length: APPLICANTS }, (_, index) =>
		place({ col: index % heap.grid.cols, row: Math.floor(index / heap.grid.cols), heap }),
	);
	const distance = (spot: Spot) => Math.hypot(spot.x - heap.near.x, spot.y - heap.near.y);
	const nearest = placed.reduce((best, spot) => (distance(spot) < distance(best) ? spot : best));
	return {
		focus: { ...nearest, tilt: FOCUS_TILT, look: { ...nearest.look, pages: BUNDLE.pages } },
		others: placed
			.filter((spot) => spot.id !== nearest.id)
			.sort((a, b) => a.at + a.travel - (b.at + b.travel)),
	};
}

/** Built per language, as the rise follows the language's "CVs" (beats.ts). */
export const CAST = localized(
	(): Record<Format, Cast> => ({ landscape: cast("landscape"), portrait: cast("portrait") }),
);
