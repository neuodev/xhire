import { random } from "remotion";
import { GATES, half, RIVER } from "@/projects/explainer/components/pipeline/layout";

/**
 * The applicants as a steady stream of dots, right to left, the same on every render. At each
 * narrowing the river leaves the outer ones behind: they carry straight on through the bank,
 * drift outward, slow and fade. The five who make it are blue from the start, among the crowd.
 */

/**
 * How many dots enter over one loop, and how many get past each gate, tuned so that at any
 * moment the river narrows like 300, 120, 80 and 50, and the end holds about 5 blue ones.
 */
const STREAM = 1620;
/** How many dots get past each gate. */
const PASSED = [800, 705, 600, 24];

/** The fate of the five who make it: past every gate. */
export const BEST = PASSED.length;
const WIDEST = 0.92;

/** One full pass of the stream, in frames, and the stream's speed in px per frame. */
const LOOP = 360;
/** The stream's speed in px per frame. */
const SPEED = 190 / 30;

/** Where the five slow down as they arrive at the shortlist, how much, and where they end. */
const SLOW = { x: 720, factor: 8 };
/** Where the five end. */
const END = RIVER.left + 5;

/** Frames a filtered dot takes to drift out and fade. */
const TAIL = 48;

/** The stream enters a little right of the river so no dot pops in on screen. */
const SOURCE = RIVER.right + 20;

export type Particle = {
	id: string;
	/** Where across the river it swims, -1 the top bank to 1 the bottom one. */
	lane: number;
	/** For the five: where they swim in the wide part, before they gather to the middle. */
	wide: number;
	/** Gates passed: 0 to 3 for the ones left behind, BEST (4) for the five. */
	fate: number;
	phase: number;
	size: number;
	tone: string;
	sway: number;
	/** For the ones left behind: where the river stops carrying them, and how they drift out. */
	leave: number;
	drift: number;
	run: number;
};

function smooth(value: number): number {
	const t = Math.min(1, Math.max(0, value));
	return t * t * (3 - 2 * t);
}

function gate(order: number) {
	const found = GATES.at(order);
	if (!found) throw new Error(`No gate ${order}`);
	return found;
}

function span(order: number): number {
	return gate(order).x - gate(order + 1).x;
}

const TONES = ["mute", "mute", "faint", "body"];
const SIZES = [2.4, 2.8, 3.2];

function pick<T>({ list, seed }: { list: T[]; seed: string }): T {
	const found = list.at(Math.floor(random(seed) * list.length));
	if (found === undefined) throw new Error("Nothing to pick from");
	return found;
}

/** Lanes sorted from the middle out: the dots nearest the middle go furthest. */
const lanes = Array.from(
	{ length: STREAM },
	(_, order) => (random(`particle-lane-${order}`) * 2 - 1) * WIDEST,
).sort((a, b) => Math.abs(a) - Math.abs(b));

function fateOf(rank: number): number {
	return PASSED.filter((count) => rank < count).length;
}

export const PARTICLES: Particle[] = lanes.map((lane, rank) => {
	const id = `particle-${rank}`;
	const fate = fateOf(rank);
	const leaving = fate < BEST;
	return {
		id,
		lane,
		wide: (random(`${id}-wide`) * 2 - 1) * 0.8,
		fate,
		phase: random(`${id}-phase`) * LOOP,
		size: pick({ list: SIZES, seed: `${id}-size` }),
		tone: pick({ list: TONES, seed: `${id}-tone` }),
		sway: random(`${id}-sway`) * Math.PI * 2,
		leave: leaving ? gate(fate).x - (0.15 + random(`${id}-leave`) * 0.4) * span(fate) : 0,
		drift: 30 + random(`${id}-drift`) * 30,
		run: 150 + random(`${id}-run`) * 80,
	};
});

/**
 * The widest lane still going past each gate, so the ones who pass spread out to fill the
 * narrower river after it.
 */
const reach = PASSED.map((count) =>
	Math.max(...lanes.slice(0, count).map((lane) => Math.abs(lane))),
);

function spread(x: number): number {
	return GATES.slice(0, -1).reduce((value, entry, order) => {
		const next = reach.at(order);
		if (x >= entry.x || next === undefined) return value;
		return value + (next - value) * smooth(((entry.x - x) / span(order) - 0.2) / 0.6);
	}, WIDEST);
}

function laneAt({ particle, x }: { particle: Particle; x: number }): number {
	const kept = particle.fate > 0 ? (particle.lane / spread(x)) * WIDEST : particle.lane;
	if (particle.fate < BEST) return kept;
	const gathered = smooth((gate(0).x - x) / (gate(0).x - gate(3).x));
	return particle.wide * (1 - gathered) + kept * gathered;
}

function yAt({ particle, x }: { particle: Particle; x: number }): number {
	const lane = Math.max(-0.95, Math.min(0.95, laneAt({ particle, x })));
	return RIVER.middle + lane * (half(x) - 10) + 4 * Math.sin(x / 60 + particle.sway);
}

export type Spot = { x: number; y: number; opacity: number };

/** Where a particle is at `frame`, and how visible; null once it has gone. */
export function spotAt({ particle, frame }: { particle: Particle; frame: number }): Spot | null {
	const time = (frame + particle.phase) % LOOP;
	const flowing = SOURCE - SPEED * time;
	const entering = Math.min(1, (SOURCE - flowing) / 40);

	if (particle.fate === BEST) {
		const slowFrom = (SOURCE - SLOW.x) / SPEED;
		const x = time > slowFrom ? SLOW.x - ((time - slowFrom) * SPEED) / SLOW.factor : flowing;
		if (x < END) return null;
		return { x, y: yAt({ particle, x }), opacity: Math.min(entering, (x - END) / 12) };
	}

	if (flowing >= particle.leave) {
		return { x: flowing, y: yAt({ particle, x: flowing }), opacity: entering };
	}

	const out = (time - (SOURCE - particle.leave) / SPEED) / TAIL;
	if (out > 1) return null;
	const eased = 1 - (1 - out) ** 2;
	const side = Math.sign(particle.lane) || 1;
	return {
		x: particle.leave - particle.run * eased,
		y: yAt({ particle, x: particle.leave }) + side * particle.drift * eased * eased,
		opacity: 1 - smooth((out - 0.15) / 0.85),
	};
}
