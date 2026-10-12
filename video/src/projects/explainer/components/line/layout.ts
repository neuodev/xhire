import { random } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import { across, currentLanguage } from "@/projects/explainer/language";

/**
 * The line of 300 applicants that the calls and picked scenes share: the same people, in the
 * same order and shades, standing in one row. Position 0 is the front of the line, on the
 * right; the line runs left, off the frame. English mirrors it (place below).
 */
export const LINE = {
	total: 300,
	/** The row's centre line on screen, mid-frame and clear of the captions under y 900. */
	y: 520,
	avatar: 88,
	/** From one person's centre to the next, at scale 1: 16 px between two avatars. */
	spacing: 104,
};

export const FRAME_WIDTH = 1920;

export type Shade = 0 | 1 | 2;
export type Applicant = { position: number; shade: Shade };

/**
 * A steady mix of grey tones so the crowd is not one flat grey: mostly light. Seeded by the
 * position, so each person keeps their shade in both scenes.
 */
function shadeOf(position: number): Shade {
	const roll = random(`queue-applicant-${position}`);
	if (roll < 0.5) return 0;
	if (roll < 0.85) return 1;
	return 2;
}

/** All 300 applicants, in order of arrival. */
export const applicants: Applicant[] = Array.from({ length: LINE.total }, (_, position) => ({
	position,
	shade: shadeOf(position),
}));

/**
 * The camera over the line: the point `focus` px along the line (from the front, at scale 1)
 * sits at screen x `anchor`, and everything is drawn `scale` times its size.
 * Example: { anchor: 1500, focus: 0, scale: 1 } puts the front at x 1500 and the person at
 * position 3 at 1500 - 3 * 104 = 1188.
 */
export type View = { anchor: number; focus: number; scale: number };

export type Place = { x: number; size: number };

/**
 * Where one applicant's centre sits on screen, and how big they are drawn. `position` may be
 * fractional while someone moves up a place: 2.5 is halfway between the third and fourth spot.
 * Views are written for Arabic, the front on the right; English mirrors the result across the
 * frame, so its front is on the left and the line runs right.
 * Example: with { anchor: 1500, focus: 0, scale: 1 } the front stands at x 1500 in Arabic and
 * x 420 in English.
 */
export function place({ view, position }: { view: View; position: number }): Place {
	return {
		x: across({
			language: currentLanguage(),
			x: view.anchor - (position * LINE.spacing - view.focus) * view.scale,
			width: FRAME_WIDTH,
		}),
		size: LINE.avatar * view.scale,
	};
}

/** A point in px. */
export type Point = { x: number; y: number };

/**
 * Portrait: the line too long for a row, so it winds back and forth in rows like an airport
 * queue. The front row runs right to left from the front (position 0 at its right end), the
 * next row back left to right, and so on. Each row turns into the next straight down, so
 * someone moving up a place at a turn steps up a row instead of jumping across.
 * `pitch` is the distance between neighbours' centres, across and down: LINE.spacing (104) for
 * plain avatars, more where rings go round them so the rings never touch.
 * The point is in px at scale 1, from the left column's centre and the front row's centre.
 * Example: 6 columns wide at pitch 104, position 0 is at x 520 (5 x 104), y 0; position 5 at
 * x 0, y 0; position 6 at x 0, y 104; position 5.5, halfway round the turn, at x 0, y 52;
 * position 11 at x 520, y 104.
 */
export type Winding = { columns: number; pitch: number };

export function wound({ position, winding }: { position: number; winding: Winding }): Point {
	const before = slot({ index: Math.floor(position), winding });
	const after = slot({ index: Math.ceil(position), winding });
	const between = position - Math.floor(position);

	return {
		x: before.x + (after.x - before.x) * between,
		y: before.y + (after.y - before.y) * between,
	};
}

/**
 * One whole place in the wound queue. Even rows count their columns from the right, odd rows
 * from the left.
 * Example: 6 columns wide at pitch 104, index 8 is row 1, third from the left: x 208, y 104.
 */
function slot({ index, winding }: { index: number; winding: Winding }): Point {
	const { columns, pitch } = winding;
	const row = Math.floor(index / columns);
	const along = index % columns;
	const column = row % 2 === 0 ? columns - 1 - along : along;
	return { x: column * pitch, y: row * pitch };
}

/** Whether any part of an avatar at `spot` is inside the frame. */
export function onScreen({ x, size }: Place): boolean {
	return x + size > 0 && x - size < FRAME_WIDTH;
}

/**
 * Frames between two people's entrances, front first, and the most of them that wait: from the
 * 25th back, everyone enters together.
 */
const STAGGER = 0.8;
const LAST_STAGGERED = 24;

/**
 * How far one person has come in, 0 to 1, when the line appears from frame `at`, front first.
 * Example: with `at` 4, the front starts at frame 4 and position 10 at frame 12.
 */
export function arrival({ frame, at, position }: { frame: number; at: number; position: number }) {
	const start = at + Math.min(position, LAST_STAGGERED) * STAGGER;
	return progress({ frame, at: start, frames: 10 });
}
