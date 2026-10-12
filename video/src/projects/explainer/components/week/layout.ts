import { type Format, useFormat } from "@/projects/explainer/format";
import { currentLanguage, leftOf } from "@/projects/explainer/language";

/**
 * The geometry of one week in Google Calendar's week view, drawn right to left as it reads in
 * Arabic: the hour gutter on the right, Sunday the first column from the right. Every size is
 * in the card's own pixels at full size; scenes scale the whole card down.
 */

/** The card's height, in both formats. Its width depends on how many days it shows (Columns). */
export const CARD = { height: 784 };

/** The top bar (Today, the arrows, the month), then the row of day headers under it. */
export const BAR = 96;
/** The row of day headers under the top bar. */
export const HEAD = 208;

/**
 * One hour of the grid, and the day it shows: 9 AM to 5 PM, so 8 rows end at the card's foot
 * (208 + 8 x 72 = 784).
 */
export const ROW = 72;
/** The first hour of the day the grid shows: 9 AM. */
export const FIRST = 9;
/** The hour the day the grid shows ends at: 5 PM. */
export const LAST = 17;

/** The hour labels' gutter on the right. */
export const GUTTER = 112;

/**
 * How wide the card is and how many days it shows, the days to the gutter's left:
 *   landscape  1680 wide, Sunday to Thursday: (1680 - 112) / 5 = 313.6 a column.
 *   portrait   768 wide, so it sits 16 px inside the 800 px safe zone, Sunday and Monday only:
 *              (768 - 112) / 2 = 328 a column. Three days would leave 218.7 a column, and a busy
 *              hour split between an interview (180) and the work it pushed aside would keep
 *              only 22.7 px for the struck title, so two days is what still reads on a phone.
 */
export type Columns = { width: number; days: number; area: number; column: number };

function columnsOf({ width, days }: { width: number; days: number }): Columns {
	const area = width - GUTTER;
	return { width, days, area, column: area / days };
}

export const COLUMNS: Record<Format, Columns> = {
	landscape: columnsOf({ width: 1680, days: 5 }),
	portrait: columnsOf({ width: 768, days: 2 }),
};

/** The columns of the scene's format. */
export function useColumns(): Columns {
	return COLUMNS[useFormat()];
}

/** Space between an event and its column's lines, and between two stacked hours. */
const INSET = 6;
/** Space between two stacked hours. */
const GAP = 2;

/**
 * How wide a hiring event lands on top of work: room for its avatar and "Interview". The work
 * keeps the rest of the column: 301.6 - 180 - 4 = 117.6 in landscape, enough for a short struck
 * title, and 316 - 180 - 4 = 132 in portrait.
 */
export const SPLIT = 180;
export const SIDE_GAP = 4;

/** The candidate's face on a hiring or final event, inside a 68 px tall event. */
export const FACE = 40;

export type Box = { x: number; y: number; width: number; height: number };

/** Where the camera puts the card in the frame: its top-left corner and its scale. */
export type Place = { x: number; y: number; scale: number };

/**
 * A day's column from the left of the card. Sunday (0) is the rightmost: at 1254.4 in
 * landscape, at 328 in portrait. Every position on the card is written this way, for Arabic;
 * cardX mirrors it for English.
 */
export function columnX({ columns, day }: { columns: Columns; day: number }): number {
	return columns.area - (day + 1) * columns.column;
}

/**
 * The left edge of something `width` wide whose Arabic left edge on the card is `x`. English
 * draws the card left to right, as Google Calendar does there: the hour gutter on the left and
 * Sunday the first column after it.
 * Example: in landscape Sunday's column (x 1254.4, 313.6 wide) sits at 1680 - 1254.4 - 313.6 =
 * 112 in English, just right of the gutter.
 */
export function cardX({ columns, x, width }: { columns: Columns; x: number; width: number }) {
	return leftOf({ language: currentLanguage(), left: x, size: width, width: columns.width });
}

/** The top of an hour's row: 9 AM is 208, 10 AM 280. */
export function hourY(hour: number): number {
	return HEAD + (hour - FIRST) * ROW;
}

type Slot = { columns: Columns; day: number; from: number; to: number };

/**
 * The box an event fills, inset from its column and its hours: in landscape Sunday 10 to 12 is
 * { x: 1260.4, y: 282, width: 301.6, height: 140 }.
 */
export function slot({ columns, day, from, to }: Slot): Box {
	return {
		x: columnX({ columns, day }) + INSET,
		y: hourY(from) + GAP,
		width: columns.column - 2 * INSET,
		height: (to - from) * ROW - 2 * GAP,
	};
}

/** The centre of the face on an event: at the event's left end, its own padding in. */
export function faceAt(box: Box): { x: number; y: number } {
	return { x: box.x + 12 + FACE / 2, y: box.y + box.height / 2 };
}

/**
 * A point of the card at its place in the frame: (100, 50) on a card at (600, 200) scaled 0.5
 * is (650, 225).
 */
export function toFrame({ place, point }: { place: Place; point: { x: number; y: number } }) {
	return { x: place.x + point.x * place.scale, y: place.y + point.y * place.scale };
}
