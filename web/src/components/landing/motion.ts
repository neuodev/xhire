/**
 * The video's motion (video/src/projects/explainer/components/motion.ts), so the page moves the
 * way the video does, plus the small maths its animations share.
 */

type Curve = (t: number) => number;

export type Point = { x: number; y: number };
export type Path = { from: Point; c1: Point; c2: Point; to: Point };

/** A CSS cubic-bezier as a function, solved for x by Newton's method. */
function bezier({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }): Curve {
	const at = (a: number, b: number, s: number) =>
		3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
	const slope = (a: number, b: number, s: number) =>
		3 * a * (1 - s) ** 2 + 6 * (b - a) * s * (1 - s) + 3 * (1 - b) * s * s;
	return (t) => {
		if (t <= 0) return 0;
		if (t >= 1) return 1;
		let s = t;
		for (let step = 0; step < 8; step++) {
			const d = slope(x1, x2, s);
			if (Math.abs(d) < 1e-6) break;
			s = clamp(s - (at(x1, x2, s) - t) / d);
		}
		return at(y1, y2, s);
	};
}

export const ease = bezier({ x1: 0.16, y1: 1, x2: 0.3, y2: 1 });
export const glide = bezier({ x1: 0.65, y1: 0, x2: 0.35, y2: 1 });

export function clamp(value: number): number {
	return Math.min(1, Math.max(0, value));
}

export function smooth(value: number): number {
	const t = clamp(value);
	return t * t * (3 - 2 * t);
}

/** How far `value` is through a window: 0 before `at`, 1 after `at + length`. */
export function phase({ value, at, length }: { value: number; at: number; length: number }) {
	return clamp((value - at) / length);
}

/**
 * How much of a story's step shows at `at` (0 to the step count): all of it on its own step,
 * handing over to the next across a short `edge`. `rise` is the matching drift, from -1 to 1.
 */
export function crossfade({ index, at, count }: { index: number; at: number; count: number }) {
	const edge = 0.07;
	const entered = index === 0 ? 1 : clamp((at - index) / edge);
	const left = index === count - 1 ? 1 : clamp((index + 1 - at) / edge);
	return { shown: Math.min(entered, left), rise: 1 - entered - (1 - left) };
}

/**
 * How far a voice's bar `order` reaches above its resting 6px at `time`, from 0 to 20 px: two
 * waves out of step, so the bars move like speech rather than in unison.
 */
export function voice({ order, time }: { order: number; time: number }): number {
	return Math.abs(Math.sin(time * 7 + order * 0.7) * Math.sin(time * 2.3 + order)) * 20;
}

/** The same number in [0, 1) for the same seed, so every visitor sees the same crowd. */
export function seeded(seed: number): number {
	const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
	return x - Math.floor(x);
}

/** One item of a list, the same one for the same seed. */
export function pick<T>({ list, seed }: { list: readonly T[]; seed: number }): T {
	const found = list.at(Math.floor(seeded(seed) * list.length));
	if (found === undefined) throw new Error("Nothing to pick from");
	return found;
}

/** The point `t` of the way along a cubic curve. */
export function along({ path, t }: { path: Path; t: number }): Point {
	const { from, c1, c2, to } = path;
	const u = 1 - t;
	const mix = (a: number, b: number, c: number, d: number) =>
		u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
	return { x: mix(from.x, c1.x, c2.x, to.x), y: mix(from.y, c1.y, c2.y, to.y) };
}
