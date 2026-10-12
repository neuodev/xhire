import { type Format, SAFE_CENTRE } from "@/projects/explainer/format";
import { translated } from "@/projects/explainer/language";

type Point = { x: number; y: number };

/**
 * Everything is placed around the centre of the content area: in landscape the middle of
 * x 120 to 1800 and y 90 to 880, in portrait the middle of the safe zone.
 */
export const CENTRES: Record<Format, Point> = {
	landscape: { x: 960, y: 485 },
	portrait: SAFE_CENTRE,
};

/**
 * The single video call: a lifted card centred in the frame, two equal tiles side by side, a
 * subtitle for the question and a control bar under them. Tops are inside the card. The
 * subtitle's language chip sits beside the question in landscape and above it in portrait.
 */
type Call = {
	width: number;
	height: number;
	pad: number;
	gap: number;
	tiles: { height: number };
	/** `chip`: the language chip's height. */
	subtitle: { top: number; height: number; chip: number; stacked: boolean };
	controls: { top: number; height: number };
};

export const CALLS: Record<Format, Call> = {
	landscape: {
		width: 1160,
		height: 620,
		pad: 24,
		gap: 24,
		tiles: { height: 408 },
		subtitle: { top: 448, height: 56, chip: 48, stacked: false },
		controls: { top: 532, height: 64 },
	},
	/**
	 * The safe zone's width less 16 px each side, so its shadow never meets the edge: 768. The
	 * tiles stand tall, 348 by 480, like phone cameras. The English question alone is about
	 * 600 px wide in body-lg, too wide to share the 720 px row with its chip, so the subtitle
	 * stacks them: the 48 px chip, 16 px of air
	 * and the 48 px line. Top to bottom, with 32 px between the parts as in landscape:
	 *   24 pad + 480 tiles + 32 + 112 subtitle + 32 + 64 controls + 24 pad = 768
	 * Centred on y 750, the card spans y 366 to 1134.
	 */
	portrait: {
		width: 768,
		height: 768,
		pad: 24,
		gap: 24,
		tiles: { height: 480 },
		subtitle: { top: 536, height: 112, chip: 48, stacked: true },
		controls: { top: 680, height: 64 },
	},
};

/** The Xhire interviewer in the call: an ink circle with the white mark, and its voice. */
export const INTERVIEWER = { size: 168, mark: 60 };

/** The candidate's face in the call. */
export const FACE = 200;

/**
 * One live call in the hub, at its own size: two panels side by side, the candidate on the
 * right, the interviewer on the left.
 */
export const MINI = { width: 150, height: 96, pad: 8, gap: 6, avatar: 44, tile: 28, mark: 12 };

/**
 * How large the mini call shows alone in the centre, before it takes its place in the hub. At
 * this size it matches the width of the shrunken call it takes over from.
 */
export const ALONE = 2;

/**
 * The hub's centre: the Xhire interviewer every call is joined to. Larger in portrait, where
 * the calls leave it more room and it carries the picture.
 */
export const HUBS: Record<Format, { size: number; mark: number }> = {
	landscape: { size: 170, mark: 64 },
	portrait: { size: 200, mark: 76 },
};

export type Slot = { id: string; ring: number; x: number; y: number };

/**
 * The hub's calls, relative to its centre, in the order they appear; the call that shrank from
 * the big one (`lead`), which takes its place without popping in; and the calls a blue dot of
 * activity travels out to (`pulses`).
 */
type Crowd = { slots: Slot[]; lead: Slot | undefined; pulses: Slot[] };

/** The closest two calls may sit, centre to centre, across and down: a tile and a 12 px gap. */
const PITCH = { x: MINI.width + 12, y: MINI.height + 12 };

/** A full ellipse of calls around the centre. `depth` counts rings from the centre out. */
type Ring = { depth: number; rx: number; ry: number; count: number };

/**
 * Two ellipses of calls, middle and outer. With tiles of 150 by 96 the outer one reaches x 140
 * to 1780 and y 110 to 860. Checked: no two tiles come closer than 12 px, nor the hub circle.
 */
const MIDDLE: Ring = { depth: 1, rx: 580, ry: 210, count: 16 };
const OUTER: Ring = { depth: 2, rx: 745, ry: 327, count: 20 };
const RINGS = [MIDDLE, OUTER];

/** The inner ring: two calls each side of the centre, where the middle ring leaves room. */
const INNER: Point[] = [
	{ x: 280, y: -56 },
	{ x: 280, y: 56 },
	{ x: -280, y: -56 },
	{ x: -280, y: 56 },
];

const SAMPLES = 2000;

function point({ ring, angle }: { ring: Ring; angle: number }): Point {
	return { x: ring.rx * Math.cos(angle), y: ring.ry * Math.sin(angle) };
}

/**
 * How many tile pitches apart two points are, along whichever axis is tighter. Spacing calls
 * by this keeps them apart as well at the flat top of an ellipse as at its steep sides.
 */
function pitches({ a, b }: { a: Point; b: Point }): number {
	return Math.max(Math.abs(b.x - a.x) / PITCH.x, Math.abs(b.y - a.y) / PITCH.y);
}

/** `count` points spread evenly round the ring, starting on the right (angle 0). */
function spread(ring: Ring): Point[] {
	const steps = Array.from({ length: SAMPLES + 1 }, (_, step) => (Math.PI * 2 * step) / SAMPLES);
	// How far along the ring each step is, in pitches.
	const along = [0];
	for (const [step, angle] of steps.entries()) {
		const before = steps.at(step - 1);
		const total = along.at(-1);
		if (step === 0 || before === undefined || total === undefined) continue;
		along.push(total + pitches({ a: point({ ring, angle: before }), b: point({ ring, angle }) }));
	}
	const length = along.at(-1);
	if (length === undefined) return [];
	return Array.from({ length: ring.count }, (_, index) => {
		const found = along.findIndex((value) => value >= (index / ring.count) * length);
		return steps.at(found);
	}).flatMap((angle) => (angle === undefined ? [] : [point({ ring, angle })]));
}

/** The angle measured from the right side, either way round: 0 on the right, PI on the left. */
function fromRight(slot: Point): number {
	return Math.abs(Math.atan2(slot.y, slot.x));
}

/**
 * Landscape: every call in the hub, in the order they appear: ring by ring from the centre out,
 * and inside each ring from the right side to the left.
 */
const WIDE: Slot[] = [
	...INNER.map((spot, index) => ({ id: `inner-${index}`, ring: 0, ...spot })),
	...RINGS.flatMap((ring) =>
		spread(ring).map((spot, index) => ({
			id: `ring-${ring.depth}-${index}`,
			ring: ring.depth,
			...spot,
		})),
	),
].sort((a, b) => a.ring - b.ring || fromRight(a) - fromRight(b));

/**
 * The call that shrank from the big one rises straight up to the top of the middle ring, a
 * path no other call crosses. The dots run out to the inner calls, whose spokes run clear.
 */
const LANDSCAPE: Crowd = {
	slots: WIDE,
	lead: WIDE.filter((slot) => slot.ring === MIDDLE.depth)
		.toSorted((a, b) => a.y - b.y)
		.at(0),
	pulses: WIDE.filter((slot) => slot.ring === 0),
};

/**
 * Portrait: the safe zone is too narrow for rings (beside the hub there is room for one call
 * each side, not two), so the calls stand in four staggered columns, 24 px apart each way,
 * that round off top and bottom into a tall oval:
 *   inner columns  x -87 and 87, rows y 180, 300 and 420 above and below the hub (6 each)
 *   outer columns  x -261 and 261, half a row lower, y 0 and 120, 240, 360 either side (7 each)
 * 26 calls round the centre (540, 750): the outer columns end 75 px past x 261, so x 204 to
 * 876; the inner columns end 48 px past y 420, so y 282 to 1218, and the outer ones 48 px past
 * y 360. All inside the safe zone. The hub's 200 px circle keeps 32 px from the nearest calls,
 * (87, 180) and its mirrors, whose nearest corner (12, 132) is 132 px from the centre.
 */
const STEP = { x: MINI.width + 24, y: MINI.height + 24 };

const COLUMNS = [
	{ x: STEP.x / 2, rows: [-3.5, -2.5, -1.5, 1.5, 2.5, 3.5] },
	{ x: (3 * STEP.x) / 2, rows: [-3, -2, -1, 0, 1, 2, 3] },
];

const TALL_SPOTS: Point[] = COLUMNS.flatMap((column) =>
	[1, -1].flatMap((side) => column.rows.map((row) => ({ x: side * column.x, y: row * STEP.y }))),
);

/**
 * How far out a call sits on the oval's terms: 1 on an ellipse through the outer columns'
 * middle and the inner columns' ends. Calls at the same distance make one ring, so the hub
 * still fills from the centre out. Examples: (87, 180) is 0.54 out, (261, 0) is 1.00, (261,
 * 360) is 1.32. Rounded to hundredths, so mirrored calls share a ring.
 */
function distance(spot: Point): number {
	const reach = { x: (3 * STEP.x) / 2, y: 3.5 * STEP.y };
	return Math.round(Math.hypot(spot.x / reach.x, spot.y / reach.y) * 100) / 100;
}

const DISTANCES = [...new Set(TALL_SPOTS.map(distance))].toSorted((a, b) => a - b);

const TALL: Slot[] = TALL_SPOTS.map((spot) => ({
	id: `tall-${spot.x}-${spot.y}`,
	ring: DISTANCES.indexOf(distance(spot)),
	...spot,
})).sort((a, b) => a.ring - b.ring || fromRight(a) - fromRight(b));

/** The lead rises from the centre to the nearest call above it on the right, (87, -180). */
const TALL_LEAD = TALL.filter((slot) => slot.ring === 0 && slot.x > 0 && slot.y < 0).at(0);

/**
 * Whether the lead, on its way from the centre to its place, ever comes within 12 px of a
 * call's tile. Its centre and size move together (hub.tsx: at a share `risen` of the way it
 * sits at lead x risen, scaled from ALONE down to 1), so this is a question of geometry alone,
 * checked at every hundredth of the way.
 * Example: halfway it is at (43, -90), 225 by 144, reaching x -69, which crosses the call at
 * (-87, -180); no other call comes near.
 */
function crossed({ slot, lead }: { slot: Slot; lead: Slot }): boolean {
	return Array.from({ length: 101 }, (_, step) => step / 100).some((risen) => {
		const scale = ALONE + (1 - ALONE) * risen;
		const gap = {
			x: Math.abs(lead.x * risen - slot.x) - (MINI.width * (scale + 1)) / 2,
			y: Math.abs(lead.y * risen - slot.y) - (MINI.height * (scale + 1)) / 2,
		};
		return Math.max(gap.x, gap.y) < 12;
	});
}

/**
 * The calls in the lead's way wait until it has arrived: they appear last, after the others in
 * their usual order. With 25 calls popping 0.4 frames apart from 2 frames after the hub beat
 * (hub.tsx), the last starts 2 + 24 x 0.4 = 11.6 frames after it, once the lead has settled
 * (10 frames after it).
 */
function clearing(slots: Slot[], lead: Slot | undefined): Slot[] {
	if (!lead) return slots;
	const blocked = (slot: Slot) => slot.id !== lead.id && crossed({ slot, lead });
	return [...slots.filter((slot) => !blocked(slot)), ...slots.filter(blocked)];
}

/**
 * The dots run out to the outer columns' middle three calls, along spokes that cross open
 * canvas between the hub and the columns. The inner calls sit too close to the hub for a dot
 * to travel.
 */
const PORTRAIT: Crowd = {
	slots: clearing(TALL, TALL_LEAD),
	lead: TALL_LEAD,
	pulses: TALL.filter((slot) => Math.abs(slot.x) > STEP.x && Math.abs(slot.y) <= STEP.y),
};

/**
 * English mirrors the hub across its centre, so its calls fill in from the left side to the
 * right and the portrait lead rises to the call above it on the left. Mirrored calls keep the
 * same gaps, so every check above still holds.
 */
function mirrored(crowd: Crowd): Crowd {
	const flip = (slot: Slot): Slot => ({ ...slot, x: -slot.x });
	return {
		slots: crowd.slots.map(flip),
		lead: crowd.lead && flip(crowd.lead),
		pulses: crowd.pulses.map(flip),
	};
}

export const CROWDS = translated<Record<Format, Crowd>>({
	ar: { landscape: LANDSCAPE, portrait: PORTRAIT },
	en: { landscape: mirrored(LANDSCAPE), portrait: mirrored(PORTRAIT) },
});
