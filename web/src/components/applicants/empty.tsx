/**
 * The picture on a job's applicants page while no one has applied, in the isometric line art of
 * Linear's empty states (DESIGN.md §13): three applicant cards lying in a stack, the top one with
 * a photo, a name and a line of details, and floating over it the job's link, joined to the card
 * by a dashed line, as the way applicants arrive. A closed job shows a lock in the link's place,
 * as no one can apply any more.
 *
 *            (⛓)
 *             ┊
 *       ◇ ○ ═══ ◇
 *      ◇  card   ◇
 *     ◇  card     ◇
 */

/** The angle the cards' edges run at in 2:1 dimetric view: a slope of 1/2, atan(1/2) ≈ 26.57°. */
const ISO_ANGLE = Math.atan(1 / 2);

/** How much of a flat length an edge keeps across the picture: cos 26.57° ≈ 0.8944. */
const ISO_ACROSS = Math.cos(ISO_ANGLE);

/** How much of a flat length an edge keeps down the picture: sin 26.57° ≈ 0.4472. */
const ISO_DOWN = Math.sin(ISO_ANGLE);

/** Where the cards are centred across the picture, in its units. */
const MIDDLE = 46;

/** Where the top card is centred down the picture, in its units. */
const TOP_CARD = 32;

/** How far each card lies under the one above it, in the picture's units. */
const CARD_GAP = 12;

/**
 * The cards, back to front: where each is centred down the picture, and how strongly its outline
 * shows, the lower ones fading.
 *   TOP_CARD 32, CARD_GAP 12 → cards at 56, 44, 32
 */
const CARDS = [
	{ y: TOP_CARD + 2 * CARD_GAP, opacity: 0.35 },
	{ y: TOP_CARD + CARD_GAP, opacity: 0.55 },
	{ y: TOP_CARD, opacity: 1 },
];

/**
 * A card, drawn flat around the origin for isometric() to lay down: 44 wide and 30 deep, its
 * corners rounded by 6. Laid down, it reaches 29.95 to each side of its middle and 14.98 above
 * and below it: the half-diagonal less what the rounding cuts off, turned by the angle.
 *   (22 + 15 − 6 × (2 − √2)) × 0.8944 ≈ 33.49 × 0.8944 ≈ 29.95 across
 *   33.49 × 0.4472 ≈ 14.98 down
 */
const CARD = { x: -22, y: -15, width: 44, height: 30, rx: 6 };

/** Where the link floats, upright over the top card's far side, and its radius, in the picture's units. */
const LINK = { cx: 64, cy: 10, r: 9 };

/**
 * The picture's view, cropped to the drawing, strokes included, so its edge lines up with the
 * text under it: the cards' sides at 46 ± 29.95 and the link's top at 10 − 9, less half a
 * stroke, down to the bottom card's front corner at 56 + 14.98.
 *   x 15.25 → 76.75 (61.5 wide), y 0.25 → 71.75 (71.5 high)
 */
const VIEW_BOX = "15.25 0.25 61.5 71.5";

/**
 * Its size on the page, in px: the view at 1.25×, within Linear's 80–100 px for empty-state art.
 *   61.5 × 1.25 ≈ 77, 71.5 × 1.25 ≈ 89
 */
const WIDTH = 77;
const HEIGHT = 89;

/**
 * The transform laying a shape drawn flat around the origin down on the floor at (MIDDLE, y):
 * its x runs down to the right and its y down to the left, both at the slope of 1/2.
 *   (10, 0) → (46 + 8.94, y + 4.47); (0, 10) → (46 − 8.94, y + 4.47)
 */
function isometric(y: number): string {
	return `matrix(${ISO_ACROSS} ${ISO_DOWN} ${-ISO_ACROSS} ${ISO_DOWN} ${MIDDLE} ${y})`;
}

/**
 * The picture. Outlines are drawn in the mute grey and the details that matter (the photo, the
 * name, the link) in the body grey; each card is filled with the panel's own colour, so it hides
 * the ones under it. Every stroke stays 1.5px however the view is scaled or laid down.
 */
export function EmptyApplicants({ closed }: { closed: boolean }) {
	return (
		<svg
			width={WIDTH}
			height={HEIGHT}
			viewBox={VIEW_BOX}
			fill="none"
			stroke="currentColor"
			strokeWidth="1.5"
			strokeLinecap="round"
			strokeLinejoin="round"
			aria-hidden="true"
			className="text-mute [&_*]:[vector-effect:non-scaling-stroke]"
		>
			{CARDS.map((card) => (
				<rect
					key={card.y}
					{...CARD}
					transform={isometric(card.y)}
					fill="var(--canvas-elevated)"
					strokeOpacity={card.opacity}
				/>
			))}
			<TopCard />
			<path d={`M${LINK.cx} 21.5V28.5`} strokeDasharray="1 2" />
			<circle {...LINK} fill="var(--canvas-elevated)" />
			<Badge closed={closed} />
		</svg>
	);
}

/**
 * What the top card holds, drawn flat for isometric() to lay down with it: a photo of radius 7
 * at its start, a name and a shorter line of details beside it, and near its far edge the small
 * ring the dashed line from the link lands in, right under the link: (9.5, −10.6) is laid down at
 *   x 46 + (9.5 + 10.6) × 0.8944 ≈ 64, y 32 + (9.5 − 10.6) × 0.4472 ≈ 31.5
 */
function TopCard() {
	return (
		<g transform={isometric(TOP_CARD)}>
			<circle cx="-11" cy="0" r="7" className="text-body" />
			<path d="M-1 -3.5H12" className="text-body" />
			<path d="M-1 3.5H7" />
			<circle cx="9.5" cy="-10.6" r="2" />
		</g>
	);
}

/** The link's face: a lock once the job is closed, a chain link while it takes applicants. */
function Badge({ closed }: { closed: boolean }) {
	if (closed) return <Lock />;
	return <Chain />;
}

/** A chain link 10 wide in the link's middle: two half-rounded ends and the bar between them. */
function Chain() {
	return (
		<path
			d="M62.5 7.5H61.5A2.5 2.5 0 0 0 61.5 12.5H62.5M65.5 7.5H66.5A2.5 2.5 0 0 1 66.5 12.5H65.5M62 10H66"
			className="text-body"
		/>
	);
}

/** A padlock in the link's middle: a body 6 × 4.75 under a shackle 3.5 wide. */
function Lock() {
	return (
		<g className="text-body">
			<rect x="61" y="9.25" width="6" height="4.75" rx="1.25" />
			<path d="M62.25 9.25V8A1.75 1.75 0 0 1 65.75 8V9.25" />
		</g>
	);
}
