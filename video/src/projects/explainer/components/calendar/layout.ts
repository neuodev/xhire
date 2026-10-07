import { random } from "remotion";

// Seven weeks of five working days, each day four two-hour interview slots.
export const WEEKS = 7;
export const DAYS = 5;
export const SLOTS = 4;

// The fifty interviews: seven a week, the last week takes the one left over.
export const INTERVIEWS = 50;
const PER_WEEK = 7;

// One small slot of a week's grid.
export const cell = { width: 28, height: 56, gap: 11 };

// The week panels sit in one row across x 120..1800, the first week on the right.
const RIGHT = 1800;
const INSET = 16;
export const panel = {
	width: 216,
	gap: 28,
	top: 416,
	height: INSET * 2 + SLOTS * cell.height + (SLOTS - 1) * cell.gap,
};

// "٧ أسابيع" and the bracket under it, spanning every panel.
export const span = { left: 120, width: 1680, labelTop: 264, bracketTop: 368, bracketHeight: 32 };

// The single slot everything gathers into, centred on the row of weeks.
export const slot = {
	width: 1040,
	height: 176,
	centreX: 960,
	centreY: panel.top + panel.height / 2,
	// The blue bar on its start (right) edge, where the interviews pour in.
	barInset: 24,
	barWidth: 8,
};

// Where the gathering blocks land: the middle of the slot's bar, inside its 2px border.
export const target = {
	x: slot.centreX + slot.width / 2 - 2 - slot.barInset - slot.barWidth / 2,
	y: slot.centreY,
};

export function panelLeft(week: number): number {
	return RIGHT - panel.width - week * (panel.width + panel.gap);
}

type Place = { week: number; day: number; slot: number };

// A slot's top-left corner in the frame; the first day is the panel's right column.
export function cellPosition({ week, day, slot: hour }: Place): { x: number; y: number } {
	return {
		x: panelLeft(week) + INSET + (DAYS - 1 - day) * (cell.width + cell.gap),
		y: panel.top + INSET + hour * (cell.height + cell.gap),
	};
}

function count(week: number): number {
	return week === WEEKS - 1 ? INTERVIEWS - PER_WEEK * (WEEKS - 1) : PER_WEEK;
}

function places(week: number): Place[] {
	return Array.from({ length: DAYS * SLOTS }, (_, n) => ({
		week,
		day: Math.floor(n / SLOTS),
		slot: n % SLOTS,
	}));
}

function placeId({ week, day, slot: hour }: Place): string {
	return `${week}-${day}-${hour}`;
}

// A week's booked slots, picked by a fixed seed and read day by day.
function booked(week: number): Place[] {
	return places(week)
		.map((place) => ({ place, key: random(`calendar-${placeId(place)}`) }))
		.sort((a, b) => a.key - b.key)
		.slice(0, count(week))
		.map((entry) => entry.place)
		.sort((a, b) => a.day - b.day || a.slot - b.slot);
}

export type Block = Place & { id: string; order: number; x: number; y: number };

// Every interview, in the order it fills in: week by week from the right.
export const blocks: Block[] = Array.from({ length: WEEKS }, (_, week) => booked(week))
	.flat()
	.map((place, order) => ({ ...place, ...cellPosition(place), order, id: placeId(place) }));

export type Week = {
	id: string;
	week: number;
	left: number;
	cells: { id: string; x: number; y: number }[];
	first: number;
	last: number;
};

function orders(week: number): number[] {
	return blocks.filter((block) => block.week === week).map((block) => block.order);
}

// Each panel with its empty slots, relative to the panel, and the range of its blocks.
export const weeks: Week[] = Array.from({ length: WEEKS }, (_, week) => {
	const left = panelLeft(week);
	const own = orders(week);
	return {
		id: `week-${week}`,
		week,
		left,
		cells: places(week).map((place) => {
			const { x, y } = cellPosition(place);
			return { id: placeId(place), x: x - left, y: y - panel.top };
		}),
		first: Math.min(...own),
		last: Math.max(...own),
	};
});
