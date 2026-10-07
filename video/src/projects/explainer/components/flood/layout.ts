import { random } from "remotion";

// The job post: a lifted card on the right, centred in the content area (y 90 to 880).
export const POST = { left: 1040, top: 190, width: 720 };

// Ahmed's applicants by the end of the count.
export const APPLICANTS = 300;

// One applicant's CV, small: the same size for every card in the pile.
export const CV = { width: 200, height: 120 };

// The steepest a CV lands, in degrees. At this tilt a CV covers about 222 by 160 px, which the
// spots below leave room for inside x 140 to 1060 (beside the post) and y 110 to 860.
const TILT = 12;

export type Spot = {
	id: string;
	x: number;
	y: number;
	tilt: number;
	from: { x: number; y: number };
};

type Range = { min: number; max: number };

// Where a tilted CV's centre may sit beside the post, so the CV stays inside x 140 to 1060 and
// y 110 to 860.
const LEFT = { x: { min: 252, max: 948 }, y: { min: 190, max: 780 } };

// How many CVs lie loose beside the post. They thin out away from it: the higher the power, the
// more of them crowd its left edge.
const LOOSE = { count: 26, crowding: 1.7 };

// Little stacks of CVs dropped on top of each other.
const STACKS = [
	{ x: 880, y: 360 },
	{ x: 760, y: 640 },
	{ x: 560, y: 430 },
];

// Centres of the CVs that peek out above and below the post, half hidden behind it.
const PEEK = { x: [1160, 1280, 1400, 1520, 1640], above: 196, below: 774 };

function within({ value, range }: { value: number; range: Range }): number {
	return Math.min(range.max, Math.max(range.min, value));
}

// A value between -1 and 1 that is the same on every render.
function jitter(seed: string): number {
	return random(seed) * 2 - 1;
}

type Place = { id: string; x: number; y: number };

// The loose CVs, spread along x in even strips (so none of the pile goes bare) at a random
// height each, so no rows or columns show.
function loosePlaces(): Place[] {
	const { x, y } = LEFT;
	return Array.from({ length: LOOSE.count }, (_, strip) => {
		const id = `loose-${strip}`;
		const along = (strip + random(`${id}-x`)) / LOOSE.count;
		return {
			id,
			x: x.max - (x.max - x.min) * along ** LOOSE.crowding,
			y: within({ value: 485 + jitter(`${id}-y`) * 300, range: y }),
		};
	});
}

// Three CVs on each stack, a little off one another.
function stackPlaces(): Place[] {
	return STACKS.flatMap((stack) =>
		["a", "b", "c"].map((layer) => {
			const id = `stack-${stack.x}-${stack.y}-${layer}`;
			return {
				id,
				x: within({ value: stack.x + jitter(`${id}-x`) * 16, range: LEFT.x }),
				y: within({ value: stack.y + jitter(`${id}-y`) * 12, range: LEFT.y }),
			};
		}),
	);
}

function peekPlaces(): Place[] {
	return PEEK.x.flatMap((x) => [
		{ id: `above-${x}`, x: x + jitter(`above-${x}`) * 20, y: PEEK.above },
		{ id: `below-${x}`, x: x + jitter(`below-${x}`) * 20, y: PEEK.below },
	]);
}

// Every CV's resting place, in the order they leave the post: the later, the higher in the pile.
// Each starts hidden behind the post, at its own point.
export const spots: Spot[] = [...loosePlaces(), ...stackPlaces(), ...peekPlaces()]
	.map((place) => ({ place, order: random(`${place.id}-order`) }))
	.sort((a, b) => a.order - b.order)
	.map(({ place }) => ({
		...place,
		tilt: jitter(`${place.id}-tilt`) * TILT,
		from: {
			x: 1330 + jitter(`${place.id}-from-x`) * 150,
			y: 480 + jitter(`${place.id}-from-y`) * 200,
		},
	}));
