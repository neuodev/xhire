import { random } from "remotion";
import { type Format, FRAMES, SAFE_CENTRE } from "@/projects/explainer/format";
import { leftOf, localized } from "@/projects/explainer/language";

/**
 * The job post, a lifted card, where it settles once the applicants arrive.
 *   landscape  on the right, centred in the content area (y 90 to 880), the pile on its left;
 *              mirrored in English: on the left (x 160), the pile on its right.
 *   portrait   across the top of the safe zone (x 180 to 900, from y 300), the pile under it.
 */
export const POST = localized(
	(language): Record<Format, { left: number; top: number; width: number }> => ({
		landscape: {
			left: leftOf({ language, left: 1040, size: 720, width: FRAMES.landscape.width }),
			top: 190,
			width: 720,
		},
		portrait: { left: SAFE_CENTRE.x - 360, top: 300, width: 720 },
	}),
);

/**
 * The post's height in portrait, in px. Its padding (48 + 48), header (72) and border (2 + 2)
 * make 172; the title adds up to 192 as its lines open (the 32 px gap under the header and two
 * lines of 80, TITLE in post.tsx), so 364 in all; the count adds its 230.
 */
export const POST_HEIGHT = { header: 172, count: 230 };

/** Ahmed's applicants by the end of the count. */
export const APPLICANTS = 300;

/** One applicant's CV, small: the same size for every card in the pile. */
export const CV = { width: 200, height: 120 };

/**
 * The steepest a CV lands, in degrees. At this tilt a CV covers about 222 by 160 px, which the
 * spots below leave room for inside x 140 to 1060 (beside the post) and y 110 to 860.
 */
const TILT = 12;

export type Spot = {
	id: string;
	x: number;
	y: number;
	tilt: number;
	from: { x: number; y: number };
};

type Range = { min: number; max: number };

/**
 * Where a tilted CV's centre may sit beside the post, so the CV stays inside x 140 to 1060 and
 * y 110 to 860.
 */
const LEFT = { x: { min: 252, max: 948 }, y: { min: 190, max: 780 } };

/**
 * How many CVs lie loose beside the post. They thin out away from it: the higher the power, the
 * more of them crowd its left edge.
 */
const LOOSE = { count: 26, crowding: 1.7 };

/** Little stacks of CVs dropped on top of each other. */
const STACKS = [
	{ x: 880, y: 360 },
	{ x: 760, y: 640 },
	{ x: 560, y: 430 },
];

/** Centres of the CVs that peek out above and below the post, half hidden behind it. */
const PEEK = { x: [1160, 1280, 1400, 1520, 1640], above: 196, below: 774 };

function within({ value, range }: { value: number; range: Range }): number {
	return Math.min(range.max, Math.max(range.min, value));
}

/** A value between -1 and 1 that is the same on every render. */
function jitter(seed: string): number {
	return random(seed) * 2 - 1;
}

type Place = { id: string; x: number; y: number };

/**
 * The loose CVs, spread along x in even strips (so none of the pile goes bare) at a random
 * height each, so no rows or columns show.
 */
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

/** Three CVs on each stack, a little off one another. */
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

/**
 * Portrait: the pile lies under the post, a mound as wide as the safe zone.
 *
 * A tilted CV reaches 111 px left and right of its centre and 80 px above and below it, so a
 * centre between x 270 and 810 keeps it inside x 159 to 921, clear of the safe zone's sides
 * (140 and 940). The post ends at y 894 (300 + 364 + 230); the loose CVs' centres lie between
 * y 1000 and 1130, so the lowest ends by 1210, 30 px above the safe zone's floor. Post and
 * pile then span about y 300 to 1200, centred on the safe zone's middle, y 750.
 */
const UNDER = { x: { min: 270, max: 810 }, y: { min: 1000, max: 1130 } };

/**
 * The loose CVs under the post. They crowd up against it: a CV's depth into the pile is a
 * random share raised to this power, so 0.5 becomes 0.31 and more of them lie near the top.
 */
const HEAPED = { count: 30, crowding: 1.6 };

/** Little stacks under the post, one in each third of the mound. */
const PILES = [
	{ x: 320, y: 1070 },
	{ x: 560, y: 1100 },
	{ x: 770, y: 1050 },
];

/**
 * Centres of the CVs that peek out under the post, their top half hidden behind it: with the
 * post's bottom at y 894, a CV centred at y 910 shows its lower 76 px.
 */
const TUCKED = { x: [290, 415, 540, 665, 790], y: 910 };

function heapedPlaces(): Place[] {
	const { x, y } = UNDER;
	return Array.from({ length: HEAPED.count }, (_, strip) => {
		const id = `heaped-${strip}`;
		const along = (strip + random(`${id}-x`)) / HEAPED.count;
		return {
			id,
			x: x.min + (x.max - x.min) * along,
			y: y.min + (y.max - y.min) * random(`${id}-y`) ** HEAPED.crowding,
		};
	});
}

function pilePlaces(): Place[] {
	return PILES.flatMap((pile) =>
		["a", "b", "c"].map((layer) => {
			const id = `pile-${pile.x}-${pile.y}-${layer}`;
			return {
				id,
				x: within({ value: pile.x + jitter(`${id}-x`) * 16, range: UNDER.x }),
				y: within({ value: pile.y + jitter(`${id}-y`) * 12, range: UNDER.y }),
			};
		}),
	);
}

function tuckedPlaces(): Place[] {
	return TUCKED.x.map((x) => ({
		id: `tucked-${x}`,
		x: within({ value: x + jitter(`tucked-${x}`) * 20, range: UNDER.x }),
		y: TUCKED.y,
	}));
}

/**
 * Where a CV starts, hidden behind the post: a random point around this centre, up to `spread`
 * px away along each axis.
 *   landscape  behind the post's middle once it is aside.
 *   portrait   behind the post's lower half, so the CVs slide out from under it.
 */
const ORIGIN: Record<Format, { x: number; y: number; spread: { x: number; y: number } }> = {
	landscape: { x: 1330, y: 480, spread: { x: 150, y: 200 } },
	portrait: { x: SAFE_CENTRE.x, y: 720, spread: { x: 200, y: 100 } },
};

const PLACES: Record<Format, Place[]> = {
	landscape: [...loosePlaces(), ...stackPlaces(), ...peekPlaces()],
	portrait: [...heapedPlaces(), ...pilePlaces(), ...tuckedPlaces()],
};

/**
 * Every CV's resting place, in the order they leave the post: the later, the higher in the pile.
 * Each starts hidden behind the post, at its own point.
 */
function spotsFor(format: Format): Spot[] {
	const origin = ORIGIN[format];
	return PLACES[format]
		.map((place) => ({ place, order: random(`${place.id}-order`) }))
		.sort((a, b) => a.order - b.order)
		.map(({ place }) => ({
			...place,
			tilt: jitter(`${place.id}-tilt`) * TILT,
			from: {
				x: origin.x + jitter(`${place.id}-from-x`) * origin.spread.x,
				y: origin.y + jitter(`${place.id}-from-y`) * origin.spread.y,
			},
		}));
}

/**
 * A spot mirrored across a frame `width` wide, for English, which reads left to right.
 * Example: in landscape a CV resting at x 252 (by the frame's left side, far from the post)
 * rests at x 1668 in English.
 */
function mirrored({ spot, width }: { spot: Spot; width: number }): Spot {
	return {
		...spot,
		x: width - spot.x,
		tilt: -spot.tilt,
		from: { x: width - spot.from.x, y: spot.from.y },
	};
}

/** Every CV's spot in each format, in the language being drawn. */
export const SPOTS = localized((language): Record<Format, Spot[]> => {
	const place = (format: Format) => {
		const spots = spotsFor(format);
		if (language === "ar") return spots;
		return spots.map((spot) => mirrored({ spot, width: FRAMES[format].width }));
	};
	return { landscape: place("landscape"), portrait: place("portrait") };
});
