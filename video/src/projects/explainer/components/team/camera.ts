import { interpolate } from "remotion";
import { HEADED } from "@/projects/explainer/components/week/heading";
import { CARD, type Place } from "@/projects/explainer/components/week/layout";
import { shownHeight, shownWidth } from "@/projects/explainer/components/week/week";

// The frame above the captions' strip, which starts at y 900.
const ABOVE = 900;

// أحمد's week alone, full size, with his heading above it, the two centred above the captions:
// x (1920 - 1680) / 2 = 120, the heading's top (900 - 72 - 784) / 2 = 22, so the card's 94.
export const FULL: Place = {
	x: (1920 - CARD.width) / 2,
	y: (ABOVE - HEADED - CARD.height) / 2 + HEADED,
	scale: 1,
};

// The four weeks at 0.47 in a 2 x 2 grid, centred above the captions. On this small a card
// the hours and the top bar cannot be read, so both fold away (1568 x 688): each card is
// 1568 x 0.47 = 737 by 688 x 0.47 = 323.4, with its heading 72 px above it. The columns sit
// 64 px apart at x (1920 - 2 x 737 - 64) / 2 = 191 and 992; a row, heading and card, is
// 395.4 tall, two of them 48 px apart start at (900 - 838.7) / 2 = 30.6, so the cards' tops
// are 102.6 and 546, and the lowest ends at 869.4.
const MINI = 0.47;
const GAP = { column: 64, row: 48 };
const WIDTH = shownWidth(0) * MINI;
const HEIGHT = shownHeight(0) * MINI;
const LEFT = (1920 - 2 * WIDTH - GAP.column) / 2;
const RIGHT = LEFT + WIDTH + GAP.column;
const TOP = (ABOVE - 2 * (HEADED + HEIGHT) - GAP.row) / 2 + HEADED;
const BOTTOM = TOP + HEIGHT + GAP.row + HEADED;

// One place per person in TEAM's order, read right to left: أحمد top right, سارة top left,
// عمر bottom right, ندى bottom left.
const GRID: Place[] = [
	{ x: RIGHT, y: TOP, scale: MINI },
	{ x: LEFT, y: TOP, scale: MINI },
	{ x: RIGHT, y: BOTTOM, scale: MINI },
	{ x: LEFT, y: BOTTOM, scale: MINI },
];

// A person's quarter of the grid.
export function seat(person: number): Place {
	const place = GRID.at(person);
	if (!place) throw new Error(`no seat for person ${person}`);
	return place;
}

// The place `k` of the way from one place to another. Scaling about the card's top-left
// corner while that corner moves gives one steady pull back.
export function between({ from, to, k }: { from: Place; to: Place; k: number }): Place {
	const mix = (a: number, b: number) => interpolate(k, [0, 1], [a, b]);
	return { x: mix(from.x, to.x), y: mix(from.y, to.y), scale: mix(from.scale, to.scale) };
}
