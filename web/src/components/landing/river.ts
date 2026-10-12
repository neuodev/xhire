import { clamp, ease, pick, seeded, smooth } from "@/components/landing/motion";
import { type Counts, MOST_APPLICANTS, STAGES, type Stage } from "@/components/landing/prices";

/**
 * The pricing river: the video's closing image (video/src/projects/explainer/components/pipeline/
 * particles.ts) drawn live and reshaped by the sliders. Applicants pour in from the start side;
 * at each gate the river narrows, and those it leaves behind carry on through the bank, drift
 * out and fade. The shortlist swims through in blue from the start, slowing as it arrives.
 * Distances run along the river from its start, mirrored onto the canvas for Arabic.
 */

export const RIVER_HEIGHT = 200;
const MIDDLE = RIVER_HEIGHT / 2;

/**
 * Each stage's gate, then the river's end, as a share of the width from the start side: five
 * gates a fifth of the river apart, each with room for its count above it.
 */
export const GATES: Record<Stage, number> = {
	applied: 0.08,
	call: 0.28,
	task: 0.48,
	interview: 0.68,
	shortlist: 0.88,
};
const END = 0.97;

/**
 * An applicant takes CROSSING seconds to cross and comes round again every LOOP seconds; the
 * shortlist slows by SLOWING over the last stretch.
 */
const LOOP = 7.5;
const CROSSING = 4.6;
const SLOWING = 7;
const REVEAL = 1.6;
const POOL = 4200;
const TONES = ["mute", "mute", "faint", "body"] as const;

export type Palette = Record<(typeof TONES)[number] | "link" | "hairline" | "water", string>;

/**
 * The river at a gate: where it is, its half height there, and the share of applicants that
 * gets past it.
 */
type Level = { at: number; half: number; reach: number };
type Segment = { from: Level; to: Level };

/**
 * Each dot's own nature, fixed: where across the river it swims (rank 0 is the middle, so the
 * middle goes furthest), when it enters, and how it drifts out once left behind.
 */
const DOTS = Array.from({ length: POOL }, (_, order) => ({
	order,
	slot: seeded(order * 1.7 + 0.3),
	rank: seeded(order * 2.3 + 1.1),
	side: seeded(order * 5.1) < 0.5 ? -1 : 1,
	phase: seeded(order * 7.7) * LOOP,
	sway: seeded(order * 3.3) * Math.PI * 2,
	size: pick({ list: [1.4, 1.6, 1.8], seed: order * 9.1 }),
	tone: pick({ list: TONES, seed: order * 4.9 }),
	leave: 0.15 + seeded(order * 6.1) * 0.4,
	drift: 14 + seeded(order * 8.3) * 18,
	run: 0.1 + seeded(order * 2.9) * 0.08,
}));

const SHORTLIST = Array.from({ length: 20 }, (_, order) => ({
	wide: (seeded(order * 11.3) * 2 - 1) * 0.75,
	lane: (seeded(order * 12.7) * 2 - 1) * 0.6,
	sway: seeded(order * 13.1) * Math.PI * 2,
}));

/**
 * The river at each gate, in stage order. Its width there follows the stage's count; the
 * share that swims on past it is the next stage's count (the shortlist, last, passes itself).
 *
 *   counts { applied: 300, call: 120, task: 80, … }, at the call's gate:
 *   half = 6 + 88 × √(120 / 500) ≈ 49 px, reach = 80 / 300 ≈ 0.27
 */
function levelsOf({ counts, width }: { counts: Counts; width: number }): Level[] {
	const half = (count: number) => 6 + 88 * Math.sqrt(count / MOST_APPLICANTS);
	return STAGES.map((stage, index) => {
		const next = STAGES.at(index + 1) ?? stage;
		return {
			at: GATES[stage] * width,
			half: half(counts[stage]),
			reach: counts[next] / counts.applied,
		};
	});
}

/** How much of a gate's label and control to show while the river draws itself in. */
export function revealed({ time, share }: { time: number; share: number }): number {
	const edge = END * ease(clamp(time / REVEAL));
	return clamp((edge - share + 0.04) / 0.08);
}

/** How far through a segment `s` is, eased across its middle: the river narrows there. */
function through({ segment, s }: { segment: Segment; s: number }): number {
	const { from, to } = segment;
	return smooth(((s - from.at) / (to.at - from.at) - 0.2) / 0.6);
}

type Frame = {
	context: CanvasRenderingContext2D;
	width: number;
	time: number;
	counts: Counts;
	rtl: boolean;
	palette: Palette;
};

/**
 * A river to draw frame by frame. Its banks ease toward the counts, and each dot takes the
 * counts' fate as it comes round, so a slider reshapes the stream rather than jolting it.
 */
export function createRiver() {
	let shape: Level[] = [];
	let last = 0;
	const laps = new Map<number, { lap: number; fate: number; on: boolean }>();

	return function draw({ context, width, time, counts, rtl, palette }: Frame) {
		const step = 1 - Math.exp(-Math.max(0, time - last) * 6);
		last = time;
		shape = levelsOf({ counts, width }).map((goal, index) => {
			const was = shape.at(index);
			if (!was) return goal;
			return {
				at: goal.at,
				half: was.half + (goal.half - was.half) * step,
				reach: was.reach + (goal.reach - was.reach) * step,
			};
		});
		const segments: Segment[] = shape.flatMap((from, index) => {
			const to = shape.at(index + 1);
			return to ? [{ from, to }] : [];
		});
		const first = shape.at(0);
		const final = segments.at(-1);
		if (!first || !final) return;

		const end = END * width;
		const half = (s: number) =>
			segments.reduce(
				(value, segment) => value + (segment.to.half - segment.from.half) * through({ segment, s }),
				first.half,
			);
		const spread = (s: number) =>
			segments.reduce(
				(value, segment) => value + (segment.from.reach - value) * through({ segment, s }),
				1,
			);

		const ratio = context.canvas.width / width;
		context.setTransform(rtl ? -ratio : ratio, 0, 0, ratio, rtl ? context.canvas.width : 0, 0);
		context.clearRect(0, 0, width, RIVER_HEIGHT);
		context.globalAlpha = 1;

		// The water and its banks, revealed from the source the first time it is seen.
		const xs = Array.from({ length: Math.ceil(end / 8) + 2 }, (_, index) =>
			Math.min(end, index * 8 - 10),
		);
		context.save();
		context.beginPath();
		context.rect(-10, 0, (end + 30) * ease(clamp(time / REVEAL)), RIVER_HEIGHT);
		context.clip();
		context.beginPath();
		for (const s of xs) context.lineTo(s, MIDDLE - half(s));
		for (const s of xs.toReversed()) context.lineTo(s, MIDDLE + half(s));
		context.fillStyle = palette.water;
		context.fill();
		context.strokeStyle = palette.hairline;
		context.lineWidth = 1.2;
		for (const sign of [-1, 1]) {
			context.beginPath();
			for (const s of xs) context.lineTo(s, MIDDLE + sign * half(s));
			context.stroke();
		}
		context.setLineDash([3, 5]);
		context.strokeStyle = palette.faint;
		for (const { at } of shape) {
			context.beginPath();
			context.moveTo(at, MIDDLE - half(at) - 14);
			context.lineTo(at, MIDDLE + half(at) + 14);
			context.stroke();
		}
		context.setLineDash([]);
		context.restore();

		const flowing = time - 0.6;
		if (flowing <= 0) return;
		const speed = end / CROSSING;
		const share = counts.applied / MOST_APPLICANTS;

		for (const dot of DOTS) {
			if (flowing < LOOP - dot.phase) continue;
			const lap = Math.floor((flowing + dot.phase) / LOOP);
			let state = laps.get(dot.order);
			if (!state || state.lap !== lap) {
				state = { lap, on: dot.slot < share, fate: fateOf({ rank: dot.rank, counts }) };
				laps.set(dot.order, state);
			}
			const segment = segments.at(state.fate);
			if (!state.on || !segment) continue;

			const s = -10 + speed * ((flowing + dot.phase) % LOOP);
			const lane = dot.side * dot.rank;
			const kept = state.fate > 0;
			const leave = segment.from.at + dot.leave * (segment.to.at - segment.from.at);
			const y = (at: number) => {
				const across = Math.max(-0.94, Math.min(0.94, kept ? lane / spread(at) : lane));
				return MIDDLE + across * (half(at) - 6) + 3 * Math.sin(at / 50 + dot.sway);
			};
			const color = palette[dot.tone];

			if (s <= leave) {
				context.globalAlpha = clamp((s + 10) / 30);
				circle({ context, x: s, y: y(s), radius: dot.size, color });
				continue;
			}
			const reach = end * dot.run;
			const out = (s - leave) / (reach * 1.6);
			if (out > 1) continue;
			const drifted = 1 - (1 - out) ** 2;
			context.globalAlpha = 1 - smooth((out - 0.15) / 0.85);
			const x = leave + reach * drifted;
			circle({
				context,
				x,
				y: y(leave) + dot.side * dot.drift * drifted ** 2,
				radius: dot.size,
				color,
			});
		}

		// The shortlist: blue from the start, gathering to the middle and slowing as it arrives.
		const slow = final.to.at - (final.to.at - final.from.at) * 0.35;
		const fast = (slow + 10) / speed;
		const life = fast + ((end - slow) * SLOWING) / speed;
		SHORTLIST.slice(0, counts.shortlist).forEach((dot, order) => {
			const delay = (order / counts.shortlist) * life;
			if (flowing < delay) return;
			const t = (flowing - delay) % life;
			const s = t < fast ? -10 + speed * t : slow + ((t - fast) * speed) / SLOWING;
			const gathered = smooth((s - first.at) / (final.from.at - first.at));
			const lane = dot.wide * (1 - gathered) + dot.lane * gathered;
			const y = MIDDLE + lane * (half(s) - 8) + 3 * Math.sin(s / 50 + dot.sway);
			const shown = Math.min(1, (s + 10) / 30, (end - s) / 14);
			context.globalAlpha = shown * 0.22;
			circle({ context, x: s, y, radius: 7, color: palette.link });
			context.globalAlpha = shown;
			circle({ context, x: s, y, radius: 2.6, color: palette.link });
		});
		context.globalAlpha = 1;
	};
}

/**
 * How many gates a dot gets past: those nearest the middle (lowest rank) go furthest. It is
 * the number of stages between applying and the shortlist whose share of applicants is above
 * the dot's rank; the shortlist swims through on its own, in blue.
 *
 *   counts { applied: 300, call: 120, task: 80, interview: 50 }: shares 0.4, 0.27, 0.17
 *   rank 0.10 → 3: called, takes the task, interviewed; leaves before the shortlist
 *   rank 0.20 → 2: called, takes the task; leaves before the interview
 *   rank 0.90 → 0: leaves before the call
 */
function fateOf({ rank, counts }: { rank: number; counts: Counts }): number {
	const between = STAGES.slice(1, -1);
	return between.filter((stage) => rank < counts[stage] / counts.applied).length;
}

type Dot = {
	context: CanvasRenderingContext2D;
	x: number;
	y: number;
	radius: number;
	color: string;
};

function circle({ context, x, y, radius, color }: Dot) {
	context.fillStyle = color;
	context.beginPath();
	context.arc(x, y, radius, 0, Math.PI * 2);
	context.fill();
}
