import { clamp, ease, pick, seeded, smooth } from "@/components/landing/motion";
import {
	type Counts,
	FINAL,
	MOST_APPLICANTS,
	STAGES,
	type Stage,
} from "@/components/landing/prices";

/**
 * The pricing river: the video's closing image (video/src/projects/explainer/components/pipeline/
 * particles.ts) drawn live and reshaped by the sliders. Applicants pour in from the start side;
 * at each gate the river narrows, and those it leaves behind carry on through the bank, drift
 * out and fade. The final list, the technical interview's candidates, swims through haloed, in
 * white on a dark page, from the start, slowing as it arrives.
 *
 * The water itself is a shader under the canvas (pricing.tsx, Water): the canvas paints the card's
 * colour all around the river, so the shader shows in the river alone, then draws the banks and
 * the dots over it. Distances run in px along the river from its start side, the canvas mirrored
 * for Arabic, so the same numbers draw it either way.
 */

// --- Size and place -------------------------------------------------------------------------

/** The canvas's height, in px: the widest river, 94 px either side of its middle, with room around. */
export const RIVER_HEIGHT = 200;

/** The river's middle line, in px from the canvas's top: 200 / 2 = 100. */
const MIDDLE = RIVER_HEIGHT / 2;

/**
 * Where each stage's gate is, as a share of the width from the start side: four gates 0.26 of
 * the river apart, each with room for its count above it. On a 960 px river, the call's at 346 px.
 */
export const GATE_BY_STAGE: Record<Stage, number> = {
	applied: 0.1,
	call: 0.36,
	task: 0.62,
	interview: 0.88,
};

/** Where the river ends, as a share of the width: past the last gate, room for the final list. */
const END = 0.97;

/** Where the river starts, in px: just off the canvas, so the dots swim in from outside it. */
const SOURCE = -10;

/** The river's half height for the fewest candidates, in px: a thread, never nothing. */
const THINNEST = 6;

/** What the most applicants (MOST_APPLICANTS) add to the half height, in px: 6 + 88 = 94. */
const WIDEST = 88;

/** How far apart the points the banks are traced through are, in px. */
const BANK_STEP = 4;

/**
 * The points traced past the river's length: the 10 px from the source to the canvas's edge, 3
 * steps of 4, and one more to land on the end.
 */
const TRACE_EXTRA = 4;

/** The banks' line, in px. */
const BANK_WIDTH = 1.2;

/**
 * Where in each stretch between two gates the river narrows, as shares of the stretch: from 0.2
 * of the way in, over the next 0.6, eased.
 */
const NARROWING = { start: 0.2, length: 0.6 };

// --- Time ------------------------------------------------------------------------------------

/** How long the river takes to draw itself in from its source the first time it is seen, in s. */
const REVEAL = 1.6;

/** How far past the river's end the drawing-in reaches, in px, so its end is drawn in full. */
const REVEAL_MARGIN = 30;

/**
 * How a gate's count fades in as the drawing-in passes it, in shares of the width: from 0.04
 * before the gate, over 0.08.
 */
const LABEL_REVEAL = { lead: 0.04, length: 0.08 };

/** How fast the banks move toward a new shape, per s: a frame at 60 fps goes a tenth of the way. */
const SETTLE_RATE = 6;

/** How long after the river starts drawing in the dots start swimming, in s. */
const FLOW_DELAY = 0.6;

/** How long an applicant takes to cross the river, in s. */
const CROSSING = 4.6;

/** How often an applicant comes round again, in s: each enters again LOOP s after it last did. */
const LOOP = 7.5;

/** How much slower the final list swims over its last stretch than the river runs. */
const SLOWING = 7;

/** The share of the last stretch, before the final gate, over which the final list slows. */
const SLOW_STRETCH = 0.35;

// --- Dots -----------------------------------------------------------------------------------

/** How many applicant dots there are: enough for the most applicants on the widest canvas. */
const POOL = 4200;

/** The most of the final list drawn: past it, more would crowd the river's end. */
const MOST_FINALISTS = 20;

/** The applicants' dot sizes, in px of radius, one each, rolled. */
const DOT_SIZES = [1.4, 1.6, 1.8];

/** How far over its first px a dot fades in from the source, in px. */
const FADE_IN = 30;

/** How far from the river's end the final list fades out, in px. */
const FADE_OUT = 14;

/** How close to a bank a dot swims, as a share of the half height: never past 0.94 of it. */
const LANE_LIMIT = 0.94;

/** The px an applicant keeps from the bank, past the half height's share it swims at. */
const DOT_MARGIN = 6;

/** The px the final list keeps from the bank. */
const FINALIST_MARGIN = 8;

/** How far a dot sways from its lane, in px. */
const SWAY = 3;

/** The px along the river of one radian of sway: a full sway every 2π × 50 ≈ 314 px. */
const SWAY_LENGTH = 50;

/** How far past its own `run` a left-behind dot is still drawn, as a multiple of it. */
const DRIFT_STRETCH = 1.6;

/** The share of its drift a left-behind dot holds before it starts to fade. */
const DRIFT_HOLD = 0.15;

/** A full turn, in radians: a dot's sway starts anywhere on it. */
const TURN = Math.PI * 2;

/** The final list's halo: its radius in px, and how strong it is. */
const HALO = { radius: 7, alpha: 0.22 };

/** The final list's dot, in px of radius. */
const FINALIST_RADIUS = 2.6;

/** Where in the stretch it fails at an applicant leaves the river: 15% to 55% of the way in. */
const LEAVE_RANGE = { from: 0.15, span: 0.4 };

/** How far off its side a left-behind applicant drifts, in px: 14 to 32. */
const DRIFT_RANGE = { from: 14, span: 18 };

/** How far on a left-behind applicant is carried, as a share of the river: 0.1 to 0.18. */
const RUN_RANGE = { from: 0.1, span: 0.08 };

/** How wide of the middle the final list starts, either way, as a share of the half height. */
const FINALIST_WIDTH = 0.75;

/** How wide of the middle the final list gathers to, either way, the same way. */
const FINALIST_LANE = 0.6;

// --- Colours ---------------------------------------------------------------------------------

/** The colours the river's canvas is drawn in, as hex. */
export type Palette = {
	/**
	 * The candidates' dots: each dot takes one, the same every frame, so a colour listed twice
	 * is twice as common. [deep blue at 70%, 55%, 40%, 25%] → a quarter of the dots each.
	 */
	dots: readonly string[];
	/** The final list's swimmers and their halo. */
	final: string;
	/** The banks. */
	bank: string;
	/** The card the river sits on, painted all around the water so the shader shows in it alone. */
	card: string;
};

/** The water's blues, as the grain wave flowing in it takes them (pricing.tsx, Water). */
export type WaterColors = {
	/** Where the wave falls away: the card's own colour, `--canvas-elevated`. */
	card: string;
	/** Deep water: `--link-soft`. */
	deep: string;
	/** The middle of the wave, between `--link-soft` and `--link`; the banks take it too. */
	glow: string;
	/** Where the wave crests: `--link`. */
	link: string;
};

/** Everything the river is drawn in, for one scheme: the canvas's colours and the water's. */
export type RiverColors = { palette: Palette; water: WaterColors };

/**
 * The candidates on a dark page: the water's deep blue (`--link-soft`, #0d2847) at 70%, 55%, 40%
 * and 25%, so they read as darker currents in the water rather than holes in it.
 */
const DARK_DOTS = ["#0d2847b3", "#0d28478c", "#0d284766", "#0d284740"];

/**
 * The same on a light page, where the water is pale: a mid blue (#1c4a8c) at 50%, 40%, 30% and 20%,
 * darker than the water but of it.
 */
const LIGHT_DOTS = ["#1c4a8c80", "#1c4a8c66", "#1c4a8c4d", "#1c4a8c33"];

/** The water's blues on a dark page, from globals.css's tokens and a blue between. */
const DARK_WATER: WaterColors = {
	card: "#111111",
	deep: "#0d2847",
	glow: "#1d4f86",
	link: "#52a8ff",
};

/** The same on a light page. */
const LIGHT_WATER: WaterColors = {
	card: "#ffffff",
	deep: "#d3e5ff",
	glow: "#a9cdfa",
	link: "#0070f3",
};

/**
 * The river's colours by scheme, as a shader and a canvas read hex and not CSS tokens: candidates
 * in the water's own blues, faint, the banks in its middle blue, and the final list white on a
 * dark page, in the link's blue on a light one, where white would vanish.
 */
export const RIVER_BY_SCHEME: Record<"dark" | "light", RiverColors> = {
	dark: {
		water: DARK_WATER,
		palette: { dots: DARK_DOTS, final: "#ffffff", bank: DARK_WATER.glow, card: DARK_WATER.card },
	},
	light: {
		water: LIGHT_WATER,
		palette: {
			dots: LIGHT_DOTS,
			final: LIGHT_WATER.link,
			bank: LIGHT_WATER.glow,
			card: LIGHT_WATER.card,
		},
	},
};

// --- The crowd -------------------------------------------------------------------------------

/**
 * What a dot's trait is rolled from: its order times `scale`, plus `shift`, each trait its own, so
 * no two traits of a dot move together.
 */
type Seed = { scale: number; shift: number };

/** The seed of each trait of an applicant's dot, by trait. */
const SEED_BY_TRAIT = {
	slot: { scale: 1.7, shift: 0.3 },
	rank: { scale: 2.3, shift: 1.1 },
	side: { scale: 5.1, shift: 0 },
	phase: { scale: 7.7, shift: 0 },
	sway: { scale: 3.3, shift: 0 },
	size: { scale: 9.1, shift: 0 },
	shade: { scale: 4.9, shift: 0 },
	leave: { scale: 6.1, shift: 0 },
	drift: { scale: 8.3, shift: 0 },
	run: { scale: 2.9, shift: 0 },
} satisfies Record<string, Seed>;

/** The seed of each trait of a final list's dot, by trait. */
const FINALIST_SEED_BY_TRAIT = {
	wide: { scale: 11.3, shift: 0 },
	lane: { scale: 12.7, shift: 0 },
	sway: { scale: 13.1, shift: 0 },
} satisfies Record<string, Seed>;

/** The seed a dot's trait is rolled from: the 4th dot's rank → 4 × 2.3 + 1.1 = 10.3. */
function seedTrait({ order, seed }: { order: number; seed: Seed }): number {
	return order * seed.scale + seed.shift;
}

/** A trait rolled for a dot, from 0 up to 1, the same for every visitor (motion.ts, seeded). */
function rollTrait({ order, seed }: { order: number; seed: Seed }): number {
	return seeded(seedTrait({ order, seed }));
}

/** A value in a range, `roll` of the way through it: 0.5 through 14 to 32 → 14 + 0.5 × 18 = 23. */
function spanRange({ range, roll }: { range: { from: number; span: number }; roll: number }) {
	return range.from + roll * range.span;
}

/** A roll turned into either side of the middle, up to `limit`: 0.25 of 0.75 → −0.375. */
function spanBothWays({ roll, limit }: { roll: number; limit: number }): number {
	return (roll * 2 - 1) * limit;
}

/** An applicant's dot: who it is in the crowd, fixed for good. */
type Candidate = {
	/** Its place in the pool, its key between frames. */
	order: number;
	/** Whether it swims at all: it does when the applicants' share of the most is above it. */
	slot: number;
	/** How good it is, 0 the best: the best swim nearest the middle and get furthest. */
	rank: number;
	/** Which side of the middle it swims on, and drifts off to: −1 or 1. */
	side: number;
	/** When in the loop it enters, in s. */
	phase: number;
	/** Where its sway starts, in radians. */
	sway: number;
	/** Its radius, in px. */
	size: number;
	/** Which of the palette's dot colours it takes, as a share of the list: 0.6 of 4 → the third. */
	shade: number;
	/** Where in the stretch it fails at it leaves the river, as a share of the stretch. */
	leave: number;
	/** How far off its side it drifts once left behind, in px. */
	drift: number;
	/** How far on it is carried once left behind, as a share of the river. */
	run: number;
};

/** Every applicant's dot, rolled once, so every visitor sees the same crowd. */
const CANDIDATES: Candidate[] = Array.from({ length: POOL }, (_, order) => ({
	order,
	slot: rollTrait({ order, seed: SEED_BY_TRAIT.slot }),
	rank: rollTrait({ order, seed: SEED_BY_TRAIT.rank }),
	side: rollTrait({ order, seed: SEED_BY_TRAIT.side }) < 0.5 ? -1 : 1,
	phase: rollTrait({ order, seed: SEED_BY_TRAIT.phase }) * LOOP,
	sway: rollTrait({ order, seed: SEED_BY_TRAIT.sway }) * TURN,
	size: pick({ list: DOT_SIZES, seed: seedTrait({ order, seed: SEED_BY_TRAIT.size }) }),
	shade: rollTrait({ order, seed: SEED_BY_TRAIT.shade }),
	leave: spanRange({ range: LEAVE_RANGE, roll: rollTrait({ order, seed: SEED_BY_TRAIT.leave }) }),
	drift: spanRange({ range: DRIFT_RANGE, roll: rollTrait({ order, seed: SEED_BY_TRAIT.drift }) }),
	run: spanRange({ range: RUN_RANGE, roll: rollTrait({ order, seed: SEED_BY_TRAIT.run }) }),
}));

/** A dot of the final list: how wide of the middle it starts, the lane it gathers to, its sway. */
type Finalist = { wide: number; lane: number; sway: number };

/** Every final list's dot, rolled once. */
const FINALISTS: Finalist[] = Array.from({ length: MOST_FINALISTS }, (_, order) => ({
	wide: spanBothWays({
		roll: rollTrait({ order, seed: FINALIST_SEED_BY_TRAIT.wide }),
		limit: FINALIST_WIDTH,
	}),
	lane: spanBothWays({
		roll: rollTrait({ order, seed: FINALIST_SEED_BY_TRAIT.lane }),
		limit: FINALIST_LANE,
	}),
	sway: rollTrait({ order, seed: FINALIST_SEED_BY_TRAIT.sway }) * TURN,
}));

// --- The river's shape -----------------------------------------------------------------------

/**
 * The river at a gate: where it is, in px along it; its half height there, in px; and the share
 * of applicants that swims on past it.
 */
type Level = { at: number; half: number; reach: number };

/** A stretch of the river between two gates. */
type Segment = { from: Level; to: Level };

/**
 * Measures the river at each gate, in stage order, for these counts. Its height there follows
 * the stage's count; the share that swims on past it is the next stage's count (the interview,
 * last, passes itself).
 *
 *   counts { applied: 300, call: 120, task: 80, … } on a 960 px river, at the call's gate:
 *   at = 0.36 × 960 ≈ 346 px, half = 6 + 88 × √(120 / 500) ≈ 49 px, reach = 80 / 300 ≈ 0.27
 */
function measureLevels({ counts, width }: { counts: Counts; width: number }): Level[] {
	return STAGES.map((stage, index) => ({
		at: GATE_BY_STAGE[stage] * width,
		half: THINNEST + WIDEST * Math.sqrt(counts[stage] / MOST_APPLICANTS),
		reach: countSwimmingOn({ counts, index }) / counts.applied,
	}));
}

/**
 * Counts who swim on past the gate of the stage at `index`: the next stage's candidates, or the
 * last stage's own, as nothing narrows it after.
 *
 *   { call: 40, task: 20, interview: 5 }: past the call → 20; past the interview → 5
 */
function countSwimmingOn({ counts, index }: { counts: Counts; index: number }): number {
	const next = STAGES.at(index + 1);
	if (next !== undefined) return counts[next];
	const last = STAGES.at(index);
	if (last === undefined) throw new Error(`no stage at ${index}`);
	return counts[last];
}

/**
 * Measures how far through its narrowing a stretch is at `s` px, eased: 0 before it narrows, 1
 * once it has.
 *
 *   the stretch 346 → 595 px, at 470 px → (124 / 249 − 0.2) / 0.6 ≈ 0.5 → halfway
 */
function measureNarrowing({ segment, s }: { segment: Segment; s: number }): number {
	const through = (s - segment.from.at) / (segment.to.at - segment.from.at);
	return smooth((through - NARROWING.start) / NARROWING.length);
}

/** The river as one frame draws it, its levels eased toward the counts. */
type Course = {
	/** Each stretch between two gates, in order. */
	segments: Segment[];
	/** The first gate. */
	first: Level;
	/** The last stretch, into the final list's gate. */
	final: Segment;
	/** Where it ends, in px. */
	end: number;
	/** Its half height at `s` px, narrowing through each stretch as each stage holds fewer. */
	half(s: number): number;
	/** The share of applicants still swimming at `s` px, falling through each stretch likewise. */
	spread(s: number): number;
};

/**
 * Measures the course of the river through these levels on a canvas `width` px wide; none
 * without two gates to run between.
 *
 *   gates at 96, 346, 595 and 845 px → 3 stretches, the river ending at 0.97 × 960 ≈ 931 px
 */
function measureCourse({ levels, width }: { levels: Level[]; width: number }): Course | null {
	const segments = levels.flatMap((from, index) => {
		const to = levels.at(index + 1);
		if (to === undefined) return [];
		return [{ from, to }];
	});
	const first = levels.at(0);
	const final = segments.at(-1);
	if (first === undefined || final === undefined) return null;
	return {
		segments,
		first,
		final,
		end: END * width,
		half: (s) =>
			segments.reduce(
				(half, segment) =>
					half + (segment.to.half - segment.from.half) * measureNarrowing({ segment, s }),
				first.half,
			),
		spread: (s) =>
			segments.reduce(
				(share, segment) => share + (segment.from.reach - share) * measureNarrowing({ segment, s }),
				1,
			),
	};
}

/**
 * Measures how much of a gate's count to show while the river draws itself in: none until the
 * drawing-in nears the gate, all of it once past.
 *
 *   the call's gate at 0.36 of the width → hidden while the drawing-in's edge is under
 *   0.36 − 0.04 = 0.32 of it, all shown from 0.32 + 0.08 = 0.40
 */
export function measureReveal({ time, share }: { time: number; share: number }): number {
	const edge = END * ease(clamp(time / REVEAL));
	return clamp((edge - share + LABEL_REVEAL.lead) / LABEL_REVEAL.length);
}

// --- Drawing ---------------------------------------------------------------------------------

/** One frame to draw: where, how wide, when, for which counts, in which direction and colours. */
type Frame = {
	context: CanvasRenderingContext2D;
	/** The canvas's width, in CSS px. */
	width: number;
	/** How long the river has been on screen, in s. */
	time: number;
	counts: Counts;
	/** Whether the page runs right to left, so the canvas is mirrored. */
	rtl: boolean;
	palette: Palette;
};

/**
 * The lap an applicant is on: which, whether it swims on it at all, and how many gates it gets
 * past. Kept until it comes round again, so a slider moved mid-lap changes it on its next.
 */
type Lap = { index: number; joined: boolean; gates: number };

/** What the river keeps between frames: its last shape, when it was drawn, and each dot's lap. */
type Memory = { levels: Level[]; last: number; lapByDot: Map<number, Lap> };

/**
 * A river to draw frame by frame. Its banks ease toward the counts, and each dot takes the
 * counts' fate as it comes round, so a slider reshapes the stream rather than jolting it.
 */
export function createRiver() {
	const memory: Memory = { levels: [], last: 0, lapByDot: new Map() };

	return function draw(frame: Frame) {
		const levels = settleLevels({ memory, frame });
		const course = measureCourse({ levels, width: frame.width });
		if (course === null) return;
		orientCanvas(frame);
		paintWater({ ...frame, course });

		/** How long the dots have been swimming, in s: none for FLOW_DELAY s after the river starts. */
		const flowing = frame.time - FLOW_DELAY;
		if (flowing <= 0) return;
		drawCandidates({ ...frame, course, flowing, lapByDot: memory.lapByDot });
		drawFinalists({ ...frame, course, flowing });
		frame.context.globalAlpha = 1;
	};
}

/**
 * Moves the river's levels toward the counts' shape by how long it has been since the last
 * frame, and keeps them for the next.
 *
 *   a gate's half at 40 px, the counts asking 50, 1/60 s on → 1 − e^(−6/60) ≈ 0.1 of the way → 41 px
 */
function settleLevels({ memory, frame }: { memory: Memory; frame: Frame }): Level[] {
	const step = 1 - Math.exp(-Math.max(0, frame.time - memory.last) * SETTLE_RATE);
	const goals = measureLevels({ counts: frame.counts, width: frame.width });
	memory.levels = goals.map((goal, index) =>
		moveLevel({ was: memory.levels.at(index), goal, step }),
	);
	memory.last = frame.time;
	return memory.levels;
}

/**
 * Moves one gate's level `step` of the way toward its goal, or straight to it on the first frame.
 *
 *   half 40 → 50 at 0.1 → 41; reach 0.4 → 0.3 at 0.1 → 0.39
 */
function moveLevel({ was, goal, step }: { was: Level | undefined; goal: Level; step: number }) {
	if (was === undefined) return goal;
	return {
		at: goal.at,
		half: was.half + (goal.half - was.half) * step,
		reach: was.reach + (goal.reach - was.reach) * step,
	};
}

/**
 * Scales the canvas from CSS px to its backing store's and, for Arabic, mirrors it, so distances
 * along the river run from the start side either way.
 *
 *   a 600 px canvas on a 1,200 px store → 2×; mirrored, x px along → 1,200 − 2x on the store
 */
function orientCanvas({ context, width, rtl }: Frame) {
	const ratio = context.canvas.width / width;
	if (rtl) {
		context.setTransform(-ratio, 0, 0, ratio, context.canvas.width, 0);
		return;
	}
	context.setTransform(ratio, 0, 0, ratio, 0, 0);
}

/**
 * Paints the card's colour over the whole canvas, then cuts the river out of it, so the water's
 * shader under the canvas shows in the river alone, and draws its banks; the river drawing in
 * from its source the first time it is seen.
 */
function paintWater({ context, width, time, palette, course }: Frame & { course: Course }) {
	context.clearRect(0, 0, width, RIVER_HEIGHT);
	context.globalAlpha = 1;
	context.fillStyle = palette.card;
	context.fillRect(0, 0, width, RIVER_HEIGHT);

	const trace = traceBanks(course.end);
	context.save();
	clipToReveal({ context, end: course.end, time });
	cutWater({ context, trace, half: course.half });
	strokeBanks({ context, trace, half: course.half, color: palette.bank });
	context.restore();
}

/**
 * Lists where the banks are traced: every BANK_STEP px from the source, the last held at the end.
 *
 *   the end at 931 px → ⌈931 / 4⌉ + 4 = 237 points, −10, −6, …, 930, 931
 */
function traceBanks(end: number): number[] {
	return Array.from({ length: Math.ceil(end / BANK_STEP) + TRACE_EXTRA }, (_, index) =>
		Math.min(end, SOURCE + index * BANK_STEP),
	);
}

/**
 * Clips what is drawn next to the part of the river drawn in so far: from the source, over
 * REVEAL s, eased, to REVEAL_MARGIN px past its end.
 *
 *   at 0 s → nothing; from 1.6 s on → −10 to 931 + 30 − 10 = 951 px
 */
function clipToReveal({
	context,
	end,
	time,
}: {
	context: CanvasRenderingContext2D;
	end: number;
	time: number;
}) {
	context.beginPath();
	context.rect(SOURCE, 0, (end + REVEAL_MARGIN) * ease(clamp(time / REVEAL)), RIVER_HEIGHT);
	context.clip();
}

/** Cuts the river's water out of what is painted, along the banks above and below the middle. */
function cutWater({
	context,
	trace,
	half,
}: {
	context: CanvasRenderingContext2D;
	trace: number[];
	half(s: number): number;
}) {
	context.beginPath();
	for (const s of trace) context.lineTo(s, MIDDLE - half(s));
	for (const s of trace.toReversed()) context.lineTo(s, MIDDLE + half(s));
	context.globalCompositeOperation = "destination-out";
	context.fill();
	context.globalCompositeOperation = "source-over";
}

/** Draws the two banks, a BANK_WIDTH px line each, above and below the middle. */
function strokeBanks({
	context,
	trace,
	half,
	color,
}: {
	context: CanvasRenderingContext2D;
	trace: number[];
	half(s: number): number;
	color: string;
}) {
	context.strokeStyle = color;
	context.lineWidth = BANK_WIDTH;
	for (const side of [-1, 1]) {
		context.beginPath();
		for (const s of trace) context.lineTo(s, MIDDLE + side * half(s));
		context.stroke();
	}
}

/**
 * Draws every applicant swimming on its lap: in the river up to where it leaves, then drifting
 * off and fading.
 */
function drawCandidates({
	context,
	counts,
	palette,
	course,
	flowing,
	lapByDot,
}: Frame & { course: Course; flowing: number; lapByDot: Map<number, Lap> }) {
	/** The river's speed, crossing it in CROSSING s: 931 px → 931 / 4.6 ≈ 202 px/s. */
	const speed = course.end / CROSSING;
	for (const dot of CANDIDATES) {
		const lap = trackLap({ dot, flowing, counts, lapByDot });
		if (lap === null || !lap.joined) continue;
		const segment = course.segments.at(lap.gates);
		if (segment === undefined) continue;
		drawCandidate({
			context,
			dot,
			kept: lap.gates > 0,
			segment,
			course,
			s: SOURCE + speed * ((flowing + dot.phase) % LOOP),
			color: readDotColor({ shade: dot.shade, palette }),
		});
	}
}

/**
 * Reads the lap an applicant is on, starting a new one as it comes round: whether it swims (its
 * slot under the applicants' share of the most) and how many gates it passes, both by the counts
 * as it sets off. None before it first enters.
 *
 *   20 s in, its phase 3 s → lap ⌊23 / 7.5⌋ = 3; 100 of 500 applicants, its slot 0.15 → it swims
 */
function trackLap({
	dot,
	flowing,
	counts,
	lapByDot,
}: {
	dot: Candidate;
	flowing: number;
	counts: Counts;
	lapByDot: Map<number, Lap>;
}): Lap | null {
	if (flowing < LOOP - dot.phase) return null;
	const index = Math.floor((flowing + dot.phase) / LOOP);
	const kept = lapByDot.get(dot.order);
	if (kept !== undefined && kept.index === index) return kept;
	const lap = {
		index,
		joined: dot.slot < counts.applied / MOST_APPLICANTS,
		gates: countGatesPassed({ rank: dot.rank, counts }),
	};
	lapByDot.set(dot.order, lap);
	return lap;
}

/**
 * Counts the gates an applicant gets past: those nearest the middle (lowest rank) go furthest.
 * It is the number of stages between applying and the final list whose share of applicants is
 * above the dot's rank; the final list swims through on its own (drawFinalists).
 *
 *   counts { applied: 300, call: 120, task: 80, interview: 50 }: shares 0.4, 0.27
 *   rank 0.20 → 2: called, takes the task; leaves before the interview
 *   rank 0.30 → 1: called; leaves before the task
 *   rank 0.90 → 0: leaves before the call
 */
function countGatesPassed({ rank, counts }: { rank: number; counts: Counts }): number {
	const between = STAGES.slice(1, -1);
	return between.filter((stage) => rank < counts[stage] / counts.applied).length;
}

/**
 * Reads the colour a dot takes of the palette's dot colours, by its shade: the same every frame.
 *
 *   shade 0.6 of [deep blue at 70%, 55%, 40%, 25%] → index ⌊0.6 × 4⌋ = 2 → deep blue at 40%
 */
function readDotColor({ shade, palette }: { shade: number; palette: Palette }): string {
	const color = palette.dots.at(Math.floor(shade * palette.dots.length));
	if (color === undefined) throw new Error("the palette has no dot colours");
	return color;
}

/**
 * Draws one applicant `s` px along the river: fading in from the source and swimming in its lane
 * until where it leaves, its `leave` share into the stretch it fails at; past it, left behind.
 *
 *   failing in the stretch 346 → 595 px, its leave 0.3 → it leaves at 346 + 0.3 × 249 ≈ 421 px
 */
function drawCandidate({
	context,
	dot,
	kept,
	segment,
	course,
	s,
	color,
}: {
	context: CanvasRenderingContext2D;
	dot: Candidate;
	/** Whether it passes a gate at all, so it spreads with those swimming on. */
	kept: boolean;
	segment: Segment;
	course: Course;
	s: number;
	color: string;
}) {
	const leave = segment.from.at + dot.leave * (segment.to.at - segment.from.at);
	if (s <= leave) {
		context.globalAlpha = clamp((s - SOURCE) / FADE_IN);
		drawCircle({
			context,
			x: s,
			y: placeAcross({ dot, kept, at: s, course }),
			radius: dot.size,
			color,
		});
		return;
	}
	drawLeftBehind({
		context,
		dot,
		out: s - leave,
		from: { x: leave, y: placeAcross({ dot, kept, at: leave, course }) },
		end: course.end,
		color,
	});
}

/**
 * Places an applicant across the river at `at` px, in px from the canvas's top: its lane (its
 * side times its rank) of the half height less DOT_MARGIN, spread wider as fewer swim on if it
 * passes a gate, never past LANE_LIMIT of it, swaying SWAY px either way.
 *
 *   rank 0.2 on the top side, half 49 px, all swimming on → 100 − 0.2 × 43 ≈ 91 px, ± 3
 */
function placeAcross({
	dot,
	kept,
	at,
	course,
}: {
	dot: Candidate;
	kept: boolean;
	at: number;
	course: Course;
}): number {
	const lane = dot.side * dot.rank;
	const spread = kept ? lane / course.spread(at) : lane;
	const across = Math.max(-LANE_LIMIT, Math.min(LANE_LIMIT, spread));
	return MIDDLE + across * (course.half(at) - DOT_MARGIN) + measureSway({ at, phase: dot.sway });
}

/**
 * Measures a dot's sway at `at` px, in px off its lane: SWAY at most, a full sway every 2π × 50 px.
 *
 *   at 157 px, its phase 0 → 3 × sin(157 / 50) ≈ 3 × sin(π) = 0
 */
function measureSway({ at, phase }: { at: number; phase: number }): number {
	return SWAY * Math.sin(at / SWAY_LENGTH + phase);
}

/**
 * Draws an applicant left behind, `out` px past where it left the river at `from`: carried on its
 * `run` of the river, easing out, drifting `drift` px off its side, and fading once past
 * DRIFT_HOLD of the way; nothing once past DRIFT_STRETCH times its run.
 *
 *   run 0.12 of a 931 px river → 112 px; 90 px out → 90 / (112 × 1.6) = 0.5 of the way →
 *   carried 112 × 0.75 = 84 px on, drifted 0.75² = 0.56 of its drift off, a third faded
 */
function drawLeftBehind({
	context,
	dot,
	out,
	from,
	end,
	color,
}: {
	context: CanvasRenderingContext2D;
	dot: Candidate;
	out: number;
	from: { x: number; y: number };
	end: number;
	color: string;
}) {
	const run = end * dot.run;
	const through = out / (run * DRIFT_STRETCH);
	if (through > 1) return;
	const drifted = 1 - (1 - through) ** 2;
	context.globalAlpha = 1 - smooth((through - DRIFT_HOLD) / (1 - DRIFT_HOLD));
	drawCircle({
		context,
		x: from.x + run * drifted,
		y: from.y + dot.side * dot.drift * drifted ** 2,
		radius: dot.size,
		color,
	});
}

/** When the final list swims fast, and slow, through a lap of the river, all in s or px. */
type Timing = {
	/** The river's speed, in px/s. */
	speed: number;
	/** Where it starts to slow, in px. */
	slow: number;
	/** How long it swims at full speed, from the source to `slow`, in s. */
	fast: number;
	/** A whole lap: the fast part, then the rest at 1/SLOWING the speed, in s. */
	life: number;
};

/**
 * Times the final list's lap: full speed from the source, slowing over the last SLOW_STRETCH of
 * the stretch into the final gate.
 *
 *   final stretch 595 → 845 px, end 931 px, 202 px/s → slow at 845 − 250 × 0.35 ≈ 758 px,
 *   fast (758 + 10) / 202 ≈ 3.8 s, life 3.8 + (931 − 758) × 7 / 202 ≈ 9.8 s
 */
function timeFinalists(course: Course): Timing {
	const speed = course.end / CROSSING;
	const slow = course.final.to.at - (course.final.to.at - course.final.from.at) * SLOW_STRETCH;
	const fast = (slow - SOURCE) / speed;
	const life = fast + ((course.end - slow) * SLOWING) / speed;
	return { speed, slow, fast, life };
}

/**
 * Draws the final list, one dot per candidate up to MOST_FINALISTS, each setting off its share of
 * a lap after the one before, so they arrive one by one.
 *
 *   5 interviewed, a 9.8 s lap → setting off 0, 2, 3.9, 5.9 and 7.8 s in
 */
function drawFinalists({
	context,
	counts,
	palette,
	course,
	flowing,
}: Frame & { course: Course; flowing: number }) {
	const timing = timeFinalists(course);
	const finalists = FINALISTS.slice(0, counts[FINAL]);
	finalists.forEach((dot, order) => {
		const delay = (order / finalists.length) * timing.life;
		if (flowing < delay) return;
		drawFinalist({
			context,
			dot,
			s: placeAlong({ t: (flowing - delay) % timing.life, timing }),
			course,
			color: palette.final,
		});
	});
}

/**
 * Places a final list's dot along the river `t` s into its lap, in px: at full speed from the
 * source, then at 1/SLOWING of it.
 *
 *   2 s in → −10 + 202 × 2 = 394 px; 5 s in → 758 + (5 − 3.8) × 202 / 7 ≈ 793 px, slowed
 */
function placeAlong({ t, timing }: { t: number; timing: Timing }): number {
	if (t < timing.fast) return SOURCE + timing.speed * t;
	return timing.slow + ((t - timing.fast) * timing.speed) / SLOWING;
}

/**
 * Draws one of the final list `s` px along: starting wide of the middle and gathering to its
 * lane by the final gate, haloed, fading in from the source and out by the river's end.
 *
 *   wide 0.6, lane 0.1, halfway to the final gate → 0.6 × 0.5 + 0.1 × 0.5 = 0.35 of the half height
 */
function drawFinalist({
	context,
	dot,
	s,
	course,
	color,
}: {
	context: CanvasRenderingContext2D;
	dot: Finalist;
	s: number;
	course: Course;
	color: string;
}) {
	const gathered = smooth((s - course.first.at) / (course.final.from.at - course.first.at));
	const lane = dot.wide * (1 - gathered) + dot.lane * gathered;
	const y =
		MIDDLE + lane * (course.half(s) - FINALIST_MARGIN) + measureSway({ at: s, phase: dot.sway });
	const shown = Math.min(1, (s - SOURCE) / FADE_IN, (course.end - s) / FADE_OUT);
	context.globalAlpha = shown * HALO.alpha;
	drawCircle({ context, x: s, y, radius: HALO.radius, color });
	context.globalAlpha = shown;
	drawCircle({ context, x: s, y, radius: FINALIST_RADIUS, color });
}

/** Draws a filled circle at `x`, `y`, `radius` px across, in `color`. */
function drawCircle({
	context,
	x,
	y,
	radius,
	color,
}: {
	context: CanvasRenderingContext2D;
	x: number;
	y: number;
	radius: number;
	color: string;
}) {
	context.fillStyle = color;
	context.beginPath();
	context.arc(x, y, radius, 0, TURN);
	context.fill();
}
