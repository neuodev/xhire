// Everything is placed around the centre of the content area (x 120 to 1800, y 90 to 880).
export const CENTRE = { x: 960, y: 485 };

// The single video call: a lifted card centred in the frame, two equal tiles side by side, a
// subtitle row for the question and a control bar under them. Tops are inside the card.
export const CALL = {
	width: 1160,
	height: 620,
	pad: 24,
	gap: 24,
	tiles: { height: 408 },
	subtitle: { top: 448, height: 56 },
	controls: { top: 532, height: 64 },
};

// The Xhire interviewer in the call: an ink circle with the white mark, and its voice.
export const INTERVIEWER = { size: 168, mark: 60 };

// The candidate's face in the call.
export const FACE = 200;

// One live call in the hub, at its own size: two panels side by side, the candidate on the
// right, the interviewer on the left.
export const MINI = { width: 150, height: 96, pad: 8, gap: 6, avatar: 44, tile: 28, mark: 12 };

// How large the mini call shows alone in the centre, before it takes its place in the hub. At
// this size it matches the width of the shrunken call it takes over from.
export const ALONE = 2;

// The hub's centre: the Xhire interviewer every call is joined to.
export const HUB = { size: 170, mark: 64 };

export type Slot = { id: string; ring: number; x: number; y: number };

type Point = { x: number; y: number };

// The closest two calls may sit, centre to centre, across and down: a tile and a 12 px gap.
const PITCH = { x: MINI.width + 12, y: MINI.height + 12 };

// A full ellipse of calls around the centre. `depth` counts rings from the centre out.
type Ring = { depth: number; rx: number; ry: number; count: number };

// Two ellipses of calls, middle and outer. With tiles of 150 by 96 the outer one reaches x 140
// to 1780 and y 110 to 860. Checked: no two tiles come closer than 12 px, nor the hub circle.
const MIDDLE: Ring = { depth: 1, rx: 580, ry: 210, count: 16 };
const OUTER: Ring = { depth: 2, rx: 745, ry: 327, count: 20 };
const RINGS = [MIDDLE, OUTER];

// The inner ring: two calls each side of the centre, where the middle ring leaves room.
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

// How many tile pitches apart two points are, along whichever axis is tighter. Spacing calls
// by this keeps them apart as well at the flat top of an ellipse as at its steep sides.
function pitches({ a, b }: { a: Point; b: Point }): number {
	return Math.max(Math.abs(b.x - a.x) / PITCH.x, Math.abs(b.y - a.y) / PITCH.y);
}

// `count` points spread evenly round the ring, starting on the right (angle 0).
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

// The angle measured from the right side, either way round: 0 on the right, PI on the left.
function fromRight(slot: Point): number {
	return Math.abs(Math.atan2(slot.y, slot.x));
}

// Every call in the hub, relative to the centre, in the order they appear: ring by ring from
// the centre out, and inside each ring from the right side to the left.
export const SLOTS: Slot[] = [
	...INNER.map((spot, index) => ({ id: `inner-${index}`, ring: 0, ...spot })),
	...RINGS.flatMap((ring) =>
		spread(ring).map((spot, index) => ({
			id: `ring-${ring.depth}-${index}`,
			ring: ring.depth,
			...spot,
		})),
	),
].sort((a, b) => a.ring - b.ring || fromRight(a) - fromRight(b));

// The call that shrank from the big one rises straight up to the top of the middle ring, a
// path no other call crosses.
export const LEAD = SLOTS.filter((slot) => slot.ring === MIDDLE.depth)
	.toSorted((a, b) => a.y - b.y)
	.at(0);

// The calls a blue dot of activity travels out to: the inner ones, whose spokes run clear.
export const PULSES = SLOTS.filter((slot) => slot.ring === 0);
