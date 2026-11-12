import { interpolate } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { HEADED } from "@/projects/explainer/components/week/heading";
import { CARD, COLUMNS, type Place } from "@/projects/explainer/components/week/layout";
import { shownHeight, shownWidth } from "@/projects/explainer/components/week/week";
import { type Format, FRAMES, SAFE, SAFE_CENTRE } from "@/projects/explainer/format";
import { type Language, localized } from "@/projects/explainer/language";

/** Landscape: the frame above the captions' strip, which starts at y 900. */
const ABOVE = 900;

const LANDSCAPE = COLUMNS.landscape;
const PORTRAIT = COLUMNS.portrait;

/**
 * أحمد's week alone, full size, with his heading above it, the two centred in the frame.
 *   landscape  centred above the captions: x (1920 - 1680) / 2 = 120, the heading's top
 *              (900 - 72 - 784) / 2 = 22, so the card's 94.
 *   portrait   centred in the safe zone: the 768 px card at x 140 + (800 - 768) / 2 = 156, the
 *              heading's top 260 + (980 - 72 - 784) / 2 = 322, so the card's 394 and its foot
 *              1178, 62 px clear of the safe zone's.
 */
const FULL: Record<Format, Place> = {
	landscape: {
		x: (1920 - LANDSCAPE.width) / 2,
		y: (ABOVE - HEADED - CARD.height) / 2 + HEADED,
		scale: 1,
	},
	portrait: {
		x: SAFE.left + (SAFE.right - SAFE.left - PORTRAIT.width) / 2,
		y: SAFE.top + (SAFE.bottom - SAFE.top - HEADED - CARD.height) / 2 + HEADED,
		scale: 1,
	},
};

/**
 * The four weeks in a 2 x 2 grid. On a card this small the hours and the top bar cannot be
 * read, so both fold away.
 */
type Grid = {
	scale: number;
	gap: { column: number; row: number };
	area: { top: number; bottom: number };
};

/**
 * The four places, in TEAM's order as the language reads: in Arabic, right to left, أحمد top
 * right, جلال top left, عمر bottom right, نادر bottom left; in English, left to right, Ahmed top
 * left, Galal top right, Omar bottom left, Nader bottom right. Each row is a heading (72) over a
 * card, and the two rows sit `gap.row` apart, centred between `area.top` and `area.bottom`.
 */
function gridOf({ format, scale, gap, area, language }: Grid & GridOf): Place[] {
	const width = shownWidth({ columns: COLUMNS[format], gutter: 0 }) * scale;
	const height = shownHeight(0) * scale;
	const left = (FRAMES[format].width - 2 * width - gap.column) / 2;
	const right = left + width + gap.column;
	const first = language === "ar" ? right : left;
	const second = language === "ar" ? left : right;
	const top = (area.top + area.bottom - 2 * (HEADED + height) - gap.row) / 2 + HEADED;
	const bottom = top + height + gap.row + HEADED;
	return [
		{ x: first, y: top, scale },
		{ x: second, y: top, scale },
		{ x: first, y: bottom, scale },
		{ x: second, y: bottom, scale },
	];
}

type GridOf = { format: Format; language: Language };

const GRID = localized(
	(language): Record<Format, Place[]> => ({
		// At 0.47 each card is 1568 x 0.47 = 737 by 688 x 0.47 = 323.4. The columns sit 64 px
		// apart at x (1920 - 2 x 737 - 64) / 2 = 191 and 992; a row is 395.4 tall, two of them
		// 48 px apart start at (900 - 838.7) / 2 = 30.6, so the cards' tops are 102.6 and 546, and
		// the lowest ends at 869.4.
		landscape: gridOf({
			format: "landscape",
			language,
			scale: 0.47,
			gap: { column: 64, row: 48 },
			area: { top: 0, bottom: ABOVE },
		}),
		// At 0.5244 each card is 656 x 0.5244 = 344 by 688 x 0.5244 = 360.8, the 2-day cards side
		// by side 48 px apart: x (1080 - 2 x 344 - 48) / 2 = 172 and 564, so the grid ends at 908,
		// 32 px inside the safe zone either side. A row is 432.8 tall, two of them 40 px apart start
		// at 260 + (980 - 905.6) / 2 = 297.2, so the cards' tops are 370 and 842.8 and the lowest
		// ends at 1203.6, still clear of 1240 while its 16 px entrance rise plays.
		portrait: gridOf({
			format: "portrait",
			language,
			scale: 0.5244,
			gap: { column: 48, row: 40 },
			area: { top: SAFE.top, bottom: SAFE.bottom },
		}),
	}),
);

/** A person's quarter of the grid. */
export function seat({ format, person }: { format: Format; person: number }): Place {
	const place = GRID[format].at(person);
	if (!place) throw new Error(`no seat for person ${person}`);
	return place;
}

/** How long the landscape camera takes to pull back from أحمد's week to the four. */
const PULL = 22;

/**
 * The portrait pull back, in frames after it starts (`t`), built so every paused frame is a
 * finished layout centred in the safe zone, and nobody appears before there is room for them:
 *   0 to 14   أحمد's week shrinks to its quarter's size, centred on its own, while its hours
 *             and top bar fold away (they are gone by 14, team.tsx).
 *   12 to 18  as it lands on that size it slides right into the row it will share, making
 *             room for جلال.
 *   16        جلال comes in beside it (10 frames), once it has all but cleared his place; the
 *             row of two is centred.
 *   20 to 27  the row rises to the top of the grid, making room for the second row.
 *   26, 28    عمر and نادر come in under it as it settles, all four in place well before the
 *             red sweep at 36 ("مناسبين").
 * Each step overlaps the next, so the moves read as one: a frame is off centre only while a
 * card is moving.
 */
const STEPS = {
	shrink: [0, 14],
	slide: [12, 18],
	up: [20, 27],
	/** When each person comes in, by TEAM's order; أحمد is there from the start. */
	enters: [0, 16, 26, 28],
};

/** The landscape teammates come in one every 3 frames from 16 frames into the pull back. */
const LANDSCAPE_ENTERS = [0, 16, 19, 22];

/** When person `person` starts coming in, in frames after the pull back starts. */
export function entrance({ format, person }: { format: Format; person: number }): number {
	const at = (format === "portrait" ? STEPS.enters : LANDSCAPE_ENTERS).at(person);
	if (at === undefined) throw new Error(`no entrance for person ${person}`);
	return at;
}

/** 0 to 1 over one of the portrait steps, eased. */
function step({ t, range }: { t: number; range: number[] }): number {
	return interpolate(t, range, [0, 1], { ...clamp, easing: glide });
}

const MINI = seat({ format: "portrait", person: 0 }).scale;

/**
 * Where the portrait top row's cards sit before it rises: the row (heading over card) centred
 * on the safe zone's middle, 750 - (72 + 360.8) / 2 + 72 = 605.6.
 */
const ROW = SAFE_CENTRE.y - (HEADED + shownHeight(0) * MINI) / 2 + HEADED;

/**
 * أحمد's week `t` frames after the pull back starts, with `fine` of its hours and top bar
 * still showing.
 *   landscape  scales about the card's top-left corner while that corner moves, one steady
 *              pull back into its quarter.
 *   portrait   follows STEPS. While it shrinks it stays centred: halfway through (scale 0.762,
 *              hours half folded so 712 x 736 at full size) it sits at x 540 - 712 x 0.762 / 2 =
 *              268.7, and its heading and card, 72 + 736 x 0.762 = 632.8 tall, start at
 *              750 - 316.4 = 433.6, so the card's top is 505.6.
 */
export function ahmed({ format, t, fine }: { format: Format; t: number; fine: number }): Place {
	const from = FULL[format];
	const to = seat({ format, person: 0 });
	if (format === "landscape") {
		const k = interpolate(t, [0, PULL], [0, 1], { ...clamp, easing: glide });
		const mix = (a: number, b: number) => interpolate(k, [0, 1], [a, b]);
		return { x: mix(from.x, to.x), y: mix(from.y, to.y), scale: mix(from.scale, to.scale) };
	}
	const scale = interpolate(step({ t, range: STEPS.shrink }), [0, 1], [from.scale, to.scale]);
	const width = shownWidth({ columns: COLUMNS[format], gutter: fine }) * scale;
	const height = shownHeight(fine) * scale;
	const centred = {
		x: SAFE_CENTRE.x - width / 2,
		y: SAFE_CENTRE.y - (HEADED + height) / 2 + HEADED,
	};
	const slide = step({ t, range: STEPS.slide });
	const up = step({ t, range: STEPS.up });
	return {
		x: interpolate(slide, [0, 1], [centred.x, to.x]),
		// Once it has shrunk it is at ROW, so the centring hands over to the row's rise smoothly.
		y: interpolate(up, [0, 1], [centred.y, to.y]),
		scale,
	};
}

/**
 * A teammate's week `t` frames after the pull back starts: in its quarter, except portrait
 * جلال, who comes in beside أحمد in the centred row and rises with it.
 */
export function teammate({ format, person, t }: { format: Format; person: number; t: number }) {
	const place = seat({ format, person });
	if (format === "landscape" || person !== 1) return place;
	return { ...place, y: interpolate(step({ t, range: STEPS.up }), [0, 1], [ROW, place.y]) };
}
