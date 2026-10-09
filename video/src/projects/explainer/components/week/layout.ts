// The geometry of one week in Google Calendar's week view, drawn right to left as it reads in
// Arabic: the hour gutter on the right, Sunday the first column from the right. Every size is
// in the card's own pixels at full size (1680 x 784); scenes scale the whole card down.

export const CARD = { width: 1680, height: 784 };

// The top bar (Today, the arrows, the month), then the row of day headers under it.
export const BAR = 96;
export const HEAD = 208;

// One hour of the grid, and the day it shows: 9 AM to 5 PM, so 8 rows end at the card's foot
// (208 + 8 x 72 = 784).
export const ROW = 72;
export const FIRST = 9;
export const LAST = 17;

// The hour labels' gutter on the right, and the five work days to its left.
export const GUTTER = 112;
export const DAYS = 5;
export const AREA = CARD.width - GUTTER;
export const COLUMN = AREA / DAYS;

// Space between an event and its column's lines, and between two stacked hours.
const INSET = 6;
const GAP = 2;

// How wide a hiring event lands on top of work: room for its avatar and "Interview". The work
// keeps the rest of the column, 301.6 - 180 - 4 = 117.6, enough for a short struck title.
export const SPLIT = 180;
export const SIDE_GAP = 4;

// The candidate's face on a hiring or final event, inside a 68 px tall event.
export const FACE = 40;

export type Box = { x: number; y: number; width: number; height: number };

// Where the camera puts the card in the frame: its top-left corner and its scale.
export type Place = { x: number; y: number; scale: number };

// A day's column from the left of the card: Sunday (0) is the rightmost, at 1254.4.
export function columnX(day: number): number {
	return AREA - (day + 1) * COLUMN;
}

// The top of an hour's row: 9 AM is 208, 10 AM 280.
export function hourY(hour: number): number {
	return HEAD + (hour - FIRST) * ROW;
}

type Slot = { day: number; from: number; to: number };

// The box an event fills, inset from its column and its hours: Sunday 10 to 12 is
// { x: 1260.4, y: 282, width: 301.6, height: 140 }.
export function slot({ day, from, to }: Slot): Box {
	return {
		x: columnX(day) + INSET,
		y: hourY(from) + GAP,
		width: COLUMN - 2 * INSET,
		height: (to - from) * ROW - 2 * GAP,
	};
}

// The centre of the face on an event: at the event's left end, its own padding in.
export function faceAt(box: Box): { x: number; y: number } {
	return { x: box.x + 12 + FACE / 2, y: box.y + box.height / 2 };
}

// A point of the card at its place in the frame: (100, 50) on a card at (600, 200) scaled 0.5
// is (650, 225).
export function toFrame({ place, point }: { place: Place; point: { x: number; y: number } }) {
	return { x: place.x + point.x * place.scale, y: place.y + point.y * place.scale };
}
