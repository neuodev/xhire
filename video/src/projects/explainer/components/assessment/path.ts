import { Easing, type EasingFunction, interpolate } from "remotion";
import { CARD, GATE, LANES } from "@/projects/explainer/components/assessment/layout";
import {
	STEPS,
	type Submission,
	submissions,
} from "@/projects/explainer/components/assessment/timing";
import { clamp, ease, glide } from "@/projects/explainer/components/motion";
import { type Format, SAFE_CENTRE } from "@/projects/explainer/format";
import { localized } from "@/projects/explainer/language";

type Span = { frame: number; from: number; to: number; easing: EasingFunction };

/** 0 before `from`, 1 after `to`, eased in between. */
export function span({ frame, from, to, easing }: Span): number {
	return interpolate(frame, [from, to], [0, 1], { ...clamp, easing });
}

/** A card's centre, tilt and opacity at one frame. */
export type Placement = { x: number; y: number; rotate: number; opacity: number };

type Where = { frame: number; submission: Submission; index: number; format: Format };

/** The cards slide into the queue, front card first. */
const ENTER = { from: 2, stagger: 1.5, frames: 12 };

/** Every card has settled in the queue by this frame (2 + 3 x 1.5 + 12 = 18.5). */
const SETTLED = ENTER.from + ENTER.stagger * (submissions.length - 1) + ENTER.frames;

type Queued = { frame: number; index: number; format: Format };

/** Where a card sits in the queue: its place moves up as the cards ahead leave for the gate. */
function queued({ frame, index, format }: Queued) {
	const { deck, entry } = LANES[format];
	const departed = submissions
		.slice(0, index)
		.reduce(
			(sum, ahead) =>
				sum + span({ frame, from: ahead.at - STEPS.travel, to: ahead.at, easing: glide }),
			0,
		);
	const place = index - departed;
	const from = ENTER.from + ENTER.stagger * index;
	const arrive = span({ frame, from, to: from + ENTER.frames, easing: ease });
	return {
		x: deck.x + deck.step.x * place + entry.x * (1 - arrive),
		y: deck.y + deck.step.y * place + entry.y * (1 - arrive),
		opacity: entry.fade ? arrive : 1,
	};
}

/**
 * The card's trip: queue, gate, then straight on into the column for genuine work, or a fall
 * across the lane for poor work.
 */
export function place({ frame, submission, index, format }: Where): Placement {
	const { gate, land, fall: drop } = LANES[format];
	const { at } = submission;
	const deck = queued({ frame, index, format });
	const travel = span({ frame, from: at - STEPS.travel, to: at, easing: glide });
	const x = deck.x + (gate.x - deck.x) * travel;
	const y = deck.y + (gate.y - deck.y) * travel;
	const leave = at + STEPS.hold;

	if (submission.verdict === "poor") {
		const fall = span({
			frame,
			from: leave,
			to: leave + STEPS.drop,
			easing: Easing.in(Easing.quad),
		});
		const gone = span({ frame, from: leave + 2, to: leave + STEPS.drop, easing: Easing.linear });
		return {
			x: x + drop.x * fall,
			y: y + drop.y * fall,
			rotate: submission.tilt * fall,
			opacity: deck.opacity * (1 - gone),
		};
	}

	const exit = span({ frame, from: leave, to: leave + STEPS.exit, easing: glide });
	const shift = shifted({ frame, file: submission.file, format });
	return {
		x: x + (land.x - gate.x) * exit,
		y: y + (land.y - gate.y) * exit + shift,
		rotate: 0,
		opacity: deck.opacity,
	};
}

/** How far a column card has moved, so far, to make room for the cards after it. */
function shifted({ frame, file, format }: { frame: number; file: string; format: Format }) {
	const moves = rooms[format].get(file);
	if (!moves) return 0;
	return moves.reduce(
		(sum, move) =>
			sum + move.by * span({ frame, from: move.at, to: move.at + STEPS.push, easing: glide }),
		0,
	);
}

/** A column card moving a slot up or down, from frame `at`. */
type Move = { at: number; by: number };

/**
 * Each passed card lands in the column at its landing height, so the cards already there make
 * room first: the ones at or below it move down a slot, or, once that would take the column
 * past its bottom, the ones at or above it move up. In landscape the column ends roughly
 * centred on the lane; in portrait it has no bottom, so it always grows downwards, away from
 * the gate. Keyed by file name.
 */
function plan(format: Format): Map<string, Move[]> {
	const { land, column } = LANES[format];
	const heights = new Map<string, number>();
	const moves = new Map<string, Move[]>();
	const genuine = submissions.filter((submission) => submission.verdict === "genuine");

	for (const arriving of genuine) {
		const placed = [...heights.entries()];
		const lowest = Math.max(land.y, ...placed.map(([, height]) => height));
		const down = lowest + column.pitch + CARD.height / 2 <= column.bottom;
		const by = down ? column.pitch : -column.pitch;

		for (const [file, height] of placed) {
			const shifts = down ? height >= land.y : height <= land.y;
			if (!shifts) continue;
			heights.set(file, height + by);
			const earlier = moves.get(file);
			const move = { at: arriving.at, by };
			if (earlier) earlier.push(move);
			else moves.set(file, [move]);
		}
		heights.set(arriving.file, land.y);
	}
	return moves;
}

/** Built per language, as the cards' timings follow the voice (timing.ts). */
const rooms = localized(
	(): Record<Format, Map<string, Move[]>> => ({
		landscape: plan("landscape"),
		portrait: plan("portrait"),
	}),
);

/**
 * The camera smooths over this many frames either side, so it eases into each move a little
 * ahead of the cards and out of it a little after.
 */
const WINDOW = 12;

/**
 * How far the camera moves the whole lane down (or up, below 0) on a frame, so what is on
 * screen stays centred in the portrait safe zone. In landscape everything has its fixed place
 * and the camera stays still.
 *
 * It centres the lane's vertical extent, smoothed: the average, over the frames round this
 * one, of the midpoint between the highest top and the lowest bottom of the gate (its tab
 * included) and every card still in play. A flagged card stops counting as it starts to fall,
 * so the camera never chases it. Before the cards have settled it uses their queue places.
 * Examples, with the gate at y 750:
 *   at the start the queue's back card tops out at 750 - 228 - 30 - 64 = 428 and the gate's
 *   frame ends at 846, midpoint 637, so the camera moves everything 113 px down
 *   at the end the tab tops out at 626 and the third column card ends at 750 + 552 = 1302,
 *   midpoint 964, so the camera moves everything 214 px up
 */
export function camera({ frame, format }: { frame: number; format: Format }): number {
	if (format === "landscape") return 0;
	const samples = Array.from({ length: 2 * WINDOW + 1 }, (_, step) =>
		midpoint(Math.max(frame - WINDOW + step, SETTLED)),
	);
	const average = samples.reduce((sum, value) => sum + value, 0) / samples.length;
	return SAFE_CENTRE.y - average;
}

/** The midpoint of the portrait lane's vertical extent on one frame, before the camera moves it. */
function midpoint(frame: number): number {
	const { gate } = LANES.portrait;
	const half = CARD.height / 2 + GATE.pad;
	const cards = submissions
		.map((submission, index) => ({ submission, index }))
		.filter(
			({ submission }) => submission.verdict === "genuine" || frame < submission.at + STEPS.hold,
		)
		.map(({ submission, index }) => place({ frame, submission, index, format: "portrait" }).y);
	const top = Math.min(gate.y - half - GATE.tab / 2, ...cards.map((y) => y - CARD.height / 2));
	const bottom = Math.max(gate.y + half, ...cards.map((y) => y + CARD.height / 2));
	return (top + bottom) / 2;
}
