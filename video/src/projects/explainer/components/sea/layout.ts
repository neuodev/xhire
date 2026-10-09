import { random } from "remotion";
import { beats } from "@/projects/explainer/components/sea/beats";

// One applicant's bundle, in its own units: px on screen at the bundle's natural size.
// The CV sits on the right (x 60 to 420), its GitHub card above its portfolio card on the left
// (x -420 to 20), and up to three more CV pages peek out behind the CV, each `page` further up
// and to the right. So a full bundle reaches from x -420 to 462 and from y -282 to 240.
export const BUNDLE = { page: 14, pages: 3 };

// The farthest a bundle's corner lies from its centre, (462, -282): about 541. Used to tell
// whether any of a bundle can be on screen.
export const REACH = Math.hypot(462, -282);

// A bundle's size in the heap. At 0.16 a bundle is 141 by 84 px: small enough for 300 of them
// to fill the frame, large enough to still read as a CV, a GitHub card and a portfolio.
export const SIZE = 0.16;

// The heap, in screen px with the camera all the way out: 20 columns by 15 rows of bundles,
// one per applicant, spilling past the sides and the top of the frame and down to the caption
// strip. A cell is 99 by 60 px, smaller than a bundle, so neighbours always overlap.
const HEAP = { cols: 20, rows: 15, left: -30, right: 1950, top: -20, bottom: 880 };
const CELL = {
	width: (HEAP.right - HEAP.left) / HEAP.cols,
	height: (HEAP.bottom - HEAP.top) / HEAP.rows,
};

// How far a bundle may sit from the centre of its cell, as a share of the cell (0.35 of 99 px
// is up to 35 px), and how far it may turn, in degrees. Enough that no rows or columns show,
// little enough that the heap reads as calm.
const JITTER = 0.35;
const TILT = 6;

// How a bundle rises into place. It starts out of sight below the caption strip, its centre at
// y 1000 to 1160 (a heap bundle reaches at most 87 px from its centre), and rises straight up
// to its spot. The farther it has to go, the longer it takes, so all of them move at about the
// same speed: `frames` plus one frame per `pace` px. A bottom-row bundle 200 px below its spot
// takes 7 + 200 / 100 = 9 frames; a top-row one 1100 px below takes 7 + 1100 / 100 = 18. The
// bottom row settles first, at `first`, and the top row last, at `beats.rise.to`.
const RISE = { start: 1000, spread: 160, frames: 7, pace: 100, first: 10 };

export const APPLICANTS = HEAP.cols * HEAP.rows;

// The applicant the camera dives into: the one whose spot lies nearest this point, a little
// right of the heap's middle. Its tilt is set small, so the camera only has to turn 2 degrees to
// show it straight.
const FOCUS = { near: { x: 1000, y: 430 }, tilt: -2 };

// Where the camera brings that bundle when it is all the way in, and how large: at 1.25 the
// bundle reaches from x -525 to 578 and y -352 to 300 around its centre, so a centre at x 934,
// y 476 puts it in the middle of the frame above the caption strip (x 409 to 1512, y 124 to 776).
export const CLOSE = { x: 934, y: 476, scale: 1.25 };

export type Look = {
	seed: string;
	// GitHub user and portfolio domain.
	name: string;
	repo: string;
	// CV pages behind the first one, 0 to 3.
	pages: number;
	shade: 0 | 1 | 2;
	// Which of the three shared activity grids the GitHub card shows.
	activity: 0 | 1 | 2;
};

export type Spot = {
	id: string;
	// The bundle's centre and tilt in the heap, in screen px and degrees.
	x: number;
	y: number;
	tilt: number;
	// How it rises: from y `from` below the frame, starting at frame `at`, for `travel` frames.
	from: number;
	at: number;
	travel: number;
	look: Look;
};

const NAMES = [
	"omar",
	"sara",
	"nada",
	"karim",
	"youssef",
	"mariam",
	"ali",
	"hana",
	"ziad",
	"laila",
	"tarek",
	"mona",
];
const REPOS = ["api-gateway", "payments", "search", "ledger", "infra"];
const SHADES = [0, 1, 2] as const;

// A value between -1 and 1 that is the same on every render.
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

// How a bundle at `y` in row `row` rises. Bundles settle row by row, bottom row first, so the
// heap fills the frame from the bottom up like a tide: with `beats.rise.to` at 20, the bottom
// row settles at frames 10 to 10.7, the top row at 19.3 to 20. For example a top-row bundle at
// y 10 settling at 20 from y 1100 travels 1090 px in 7 + 1090 / 100 = 17.9 frames, so it
// starts at frame 20 - 17.9 = 2.1.
function rise({ row, y, id }: { row: number; y: number; id: string }): Rise {
	const fromBottom = HEAP.rows - 1 - row;
	const span = beats.rise.to - RISE.first;
	const settle = RISE.first + ((fromBottom + random(`${id}-settle`)) / HEAP.rows) * span;
	const from = RISE.start + random(`${id}-from`) * RISE.spread;
	const travel = RISE.frames + (from - y) / RISE.pace;
	return { from, at: settle - travel, travel };
}

function place({ col, row }: { col: number; row: number }): Spot {
	const id = `${col}-${row}`;
	const y = HEAP.top + (row + 0.5 + jitter(`${id}-y`) * JITTER) * CELL.height;
	return {
		id,
		x: HEAP.left + (col + 0.5 + jitter(`${id}-x`) * JITTER) * CELL.width,
		y,
		tilt: jitter(`${id}-tilt`) * TILT,
		...rise({ row, y, id }),
		look: look(id),
	};
}

const placed = Array.from({ length: APPLICANTS }, (_, index) =>
	place({ col: index % HEAP.cols, row: Math.floor(index / HEAP.cols) }),
);

function distance(spot: Spot): number {
	return Math.hypot(spot.x - FOCUS.near.x, spot.y - FOCUS.near.y);
}

const nearest = placed.reduce((best, spot) => (distance(spot) < distance(best) ? spot : best));

// The applicant the camera dives into: a real spot of the heap, kept where it is, drawn with
// all three CV pages behind its first one.
export const focus: Spot = {
	...nearest,
	tilt: FOCUS.tilt,
	look: { ...nearest.look, pages: BUNDLE.pages },
};

// Every other applicant, in the order they are drawn: the later one settles, the higher it
// lies in the heap. The focus is drawn after all of them, on top.
export const others: Spot[] = placed
	.filter((spot) => spot.id !== focus.id)
	.sort((a, b) => a.at + a.travel - (b.at + b.travel));
