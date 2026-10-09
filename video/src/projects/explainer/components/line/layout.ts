import { random } from "remotion";
import { progress } from "@/projects/explainer/components/motion";

// The line of 300 applicants that the calls and picked scenes share: the same people, in the
// same order and shades, standing in one row. Position 0 is the front of the line, on the
// right; the line runs left, off the frame.
export const LINE = {
	total: 300,
	// The row's centre line on screen, mid-frame and clear of the captions under y 900.
	y: 520,
	avatar: 88,
	// From one person's centre to the next, at scale 1: 16 px between two avatars.
	spacing: 104,
};

export const FRAME_WIDTH = 1920;

export type Shade = 0 | 1 | 2;
export type Applicant = { position: number; shade: Shade };

// A steady mix of grey tones so the crowd is not one flat grey: mostly light. Seeded by the
// position, so each person keeps their shade in both scenes.
function shadeOf(position: number): Shade {
	const roll = random(`queue-applicant-${position}`);
	if (roll < 0.5) return 0;
	if (roll < 0.85) return 1;
	return 2;
}

// All 300 applicants, in order of arrival.
export const applicants: Applicant[] = Array.from({ length: LINE.total }, (_, position) => ({
	position,
	shade: shadeOf(position),
}));

// The camera over the line: the point `focus` px along the line (from the front, at scale 1)
// sits at screen x `anchor`, and everything is drawn `scale` times its size.
// Example: { anchor: 1500, focus: 0, scale: 1 } puts the front at x 1500 and the person at
// position 3 at 1500 - 3 * 104 = 1188.
export type View = { anchor: number; focus: number; scale: number };

export type Place = { x: number; size: number };

// Where one applicant's centre sits on screen, and how big they are drawn. `position` may be
// fractional while someone moves up a place: 2.5 is halfway between the third and fourth spot.
export function place({ view, position }: { view: View; position: number }): Place {
	return {
		x: view.anchor - (position * LINE.spacing - view.focus) * view.scale,
		size: LINE.avatar * view.scale,
	};
}

// Whether any part of an avatar at `spot` is inside the frame.
export function onScreen({ x, size }: Place): boolean {
	return x + size > 0 && x - size < FRAME_WIDTH;
}

// Frames between two people's entrances, front first, and the most of them that wait: from the
// 25th back, everyone enters together.
const STAGGER = 0.8;
const LAST_STAGGERED = 24;

// How far one person has come in, 0 to 1, when the line appears from frame `at`, front first.
// Example: with `at` 4, the front starts at frame 4 and position 10 at frame 12.
export function arrival({ frame, at, position }: { frame: number; at: number; position: number }) {
	const start = at + Math.min(position, LAST_STAGGERED) * STAGGER;
	return progress({ frame, at: start, frames: 10 });
}
