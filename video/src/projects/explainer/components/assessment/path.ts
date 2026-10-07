import { Easing, type EasingFunction, interpolate } from "remotion";
import {
	CARD,
	COLUMN,
	DECK,
	ENTRY,
	FALL,
	GATE,
	LANE,
} from "@/projects/explainer/components/assessment/layout";
import {
	STEPS,
	type Submission,
	submissions,
} from "@/projects/explainer/components/assessment/timing";
import { clamp, ease, glide } from "@/projects/explainer/components/motion";

type Span = { frame: number; from: number; to: number; easing: EasingFunction };

// 0 before `from`, 1 after `to`, eased in between.
export function span({ frame, from, to, easing }: Span): number {
	return interpolate(frame, [from, to], [0, 1], { ...clamp, easing });
}

// A card's centre, tilt and opacity at one frame.
export type Placement = { x: number; y: number; rotate: number; opacity: number };

type Where = { frame: number; submission: Submission; index: number };

// The cards slide into the queue from the right, front card first.
const ENTER = { from: 2, stagger: 1.5, frames: 12 };

// Where a card sits in the queue: its place moves up as the cards ahead leave for the gate.
function queued({ frame, index }: { frame: number; index: number }) {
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
	return { x: DECK.x + DECK.step * place + ENTRY * (1 - arrive), y: LANE - DECK.step * place };
}

// The card's trip: queue, gate, then straight on into the column for genuine work, or a fall
// for work made with AI.
export function place({ frame, submission, index }: Where): Placement {
	const { at } = submission;
	const deck = queued({ frame, index });
	const travel = span({ frame, from: at - STEPS.travel, to: at, easing: glide });
	const x = deck.x + (GATE.x - deck.x) * travel;
	const y = deck.y + (LANE - deck.y) * travel;
	const leave = at + STEPS.hold;

	if (submission.verdict === "ai") {
		const fall = span({
			frame,
			from: leave,
			to: leave + STEPS.drop,
			easing: Easing.in(Easing.quad),
		});
		const gone = span({ frame, from: leave + 2, to: leave + STEPS.drop, easing: Easing.linear });
		return { x, y: y + FALL * fall, rotate: submission.tilt * fall, opacity: 1 - gone };
	}

	const exit = span({ frame, from: leave, to: leave + STEPS.exit, easing: glide });
	const shift = shifted({ frame, file: submission.file });
	return { x: x + (COLUMN.x - GATE.x) * exit, y: y + shift, rotate: 0, opacity: 1 };
}

// How far a column card has moved, so far, to make room for the cards after it.
function shifted({ frame, file }: { frame: number; file: string }): number {
	const moves = room.get(file);
	if (!moves) return 0;
	return moves.reduce(
		(sum, move) =>
			sum + move.by * span({ frame, from: move.at, to: move.at + STEPS.push, easing: glide }),
		0,
	);
}

// A column card moving a slot up or down, from frame `at`.
type Move = { at: number; by: number };

// Each passed card lands in the column at the lane's height, so the cards already there make
// room first: the ones at or below the lane move down a slot, or, once that would take the
// column past its bottom, the ones at or above the lane move up. The column ends roughly
// centred on the lane. Keyed by file name.
function plan(): Map<string, Move[]> {
	const heights = new Map<string, number>();
	const moves = new Map<string, Move[]>();
	const genuine = submissions.filter((submission) => submission.verdict === "genuine");

	for (const arriving of genuine) {
		const placed = [...heights.entries()];
		const lowest = Math.max(LANE, ...placed.map(([, height]) => height));
		const down = lowest + COLUMN.pitch + CARD.height / 2 <= COLUMN.bottom;
		const by = down ? COLUMN.pitch : -COLUMN.pitch;

		for (const [file, height] of placed) {
			const shifts = down ? height >= LANE : height <= LANE;
			if (!shifts) continue;
			heights.set(file, height + by);
			const earlier = moves.get(file);
			const move = { at: arriving.at, by };
			if (earlier) earlier.push(move);
			else moves.set(file, [move]);
		}
		heights.set(arriving.file, LANE);
	}
	return moves;
}

const room = plan();
