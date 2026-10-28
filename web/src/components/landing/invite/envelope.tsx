import { type Block, Box, centre, Line, Plate, radius } from "@/components/landing/invite/iso";
import { Art } from "@/components/landing/invite/panel";

/**
 * The invite: an envelope lying flat with its flap drawn on, and the invite card, lit,
 * risen out of it, two lines of text on its face. A dashed outline on the envelope marks where
 * the card lay, and a plumb line joins the two.
 */

/** The envelope, in px: 128 along x, 88 along y, 8 high, centred on the origin. */
const ENVELOPE: Block = { x: -64, y: -44, z: 0, w: 128, d: 88, h: 8 };

/** The card, in px: 96 by 64 and 3 thick, centred over the envelope. */
const CARD = { w: 96, d: 64, h: 3 };

/** How high the card floats above the envelope's top, in px. */
const RISE = 48;

/** How far down the envelope the flap's tip reaches, as a share of its depth along y. */
const FLAP = 0.55;

/** The envelope's top, in px: 0 + 8 = 8 up. */
const TOP = ENVELOPE.z + ENVELOPE.h;

/** Where the card lay, on the envelope's top: centred, (128 − 96) / 2 = 16 in along x, 12 along y. */
const PLACE = {
	...CARD,
	x: ENVELOPE.x + (ENVELOPE.w - CARD.w) / 2,
	y: ENVELOPE.y + (ENVELOPE.d - CARD.d) / 2,
	z: TOP,
};

/** The card, RISE above its place: 8 + 48 = 56 up. */
const LIFTED: Block = { ...PLACE, z: TOP + RISE };

/**
 * The text on the card's face, as lines along x: each starts 14 in from its back edge, at a
 * share of its depth, and runs a share of its width. The first, at 40% down, runs 60% across
 * (96 × 0.6 = 57.6 px); the second, at 65% down, 35% (33.6 px).
 */
const TEXT = [
	{ down: 0.4, across: 0.6 },
	{ down: 0.65, across: 0.35 },
];

/** How far the text starts from the card's back edge along x, in px. */
const INDENT = 14;

/** The envelope and its flap, where the card lay, the plumb line, and the card itself. */
export function Envelope() {
	return (
		<Art>
			<Box block={ENVELOPE} />
			<Flap />
			<Plate rect={PLACE} tone="hidden" dashed />
			<Line from={centre(PLACE)} to={{ ...centre(PLACE), z: LIFTED.z }} tone="hidden" dashed />
			<g className="motion-safe:animate-float [animation-delay:-2s]">
				<Box block={LIFTED} tone="lit" />
				<Text />
			</g>
		</Art>
	);
}

/**
 * The flap's two edges on the envelope's top, to a tip midway along x and FLAP down y,
 * (0, −44 + 88 × 0.55 = 4.4). Each starts on its back corner's curve, halfway round it: the
 * corner moved in 12 × (1 − √½) = 3.5 px along both x and y, so (−60.5, −40.5) and (60.5, −40.5).
 */
function Flap() {
	const { x, y, w, d } = ENVELOPE;
	const inset = radius(ENVELOPE) * (1 - Math.SQRT1_2);
	const tip = { x: x + w / 2, y: y + d * FLAP, z: TOP };
	const corners = [
		{ x: x + inset, y: y + inset, z: TOP },
		{ x: x + w - inset, y: y + inset, z: TOP },
	];

	return corners.map((corner) => <Line key={corner.x} from={corner} to={tip} />);
}

/** The card's text, on its top face: one line per TEXT entry, drawn in the card's ink. */
function Text() {
	const { x, y, z, w, d, h } = LIFTED;
	const top = z + h;

	return TEXT.map(({ down, across }) => (
		<Line
			key={down}
			from={{ x: x + INDENT, y: y + d * down, z: top }}
			to={{ x: x + INDENT + w * across, y: y + d * down, z: top }}
			tone="lit"
		/>
	));
}
