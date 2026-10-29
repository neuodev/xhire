/**
 * Isometric line art, as Linear draws its empty states (DESIGN.md §13). It uses 2:1 dimetric
 * view: the floor's two axes run at a slope of 1/2 (26.57°) and heights run straight up.
 *
 * A picture places things where they stand in its scene: x and y along the floor, z up from it.
 * These parts draw them: a shape laid flat on the floor, a block, a cylinder and a ball. Each
 * is filled with the panel's colour, so it hides whatever stands behind it. Draw a scene from
 * the back first to the front last, the back being the things with the smallest x + y.
 *
 *          z
 *          │
 *      y ╱ │ ╲ x
 *
 * The picture draws its strokes with `currentColor` and keeps them 1.5px with
 * `vector-effect: non-scaling-stroke`, however its view is scaled or laid down.
 */

import type { ReactNode } from "react";

/** The angle the floor's axes run at: a slope of 1/2, atan(1/2) ≈ 26.57°. */
const ISO_ANGLE = Math.atan(1 / 2);

/** How much of a length along the floor shows across the picture: cos 26.57° ≈ 0.8944. */
const ISO_ACROSS = Math.cos(ISO_ANGLE);

/** How much of a length along the floor shows down the picture: sin 26.57° ≈ 0.4472. */
const ISO_DOWN = Math.sin(ISO_ANGLE);

/**
 * How much wider than its radius a circle on the floor draws across the picture. A floor
 * circle draws as an ellipse that is wider across and flatter down than the circle.
 *   radius 10 → 10 × √2 × 0.8944 ≈ 12.65 to each side
 */
const CIRCLE_ACROSS = Math.SQRT2 * ISO_ACROSS;

/**
 * How much of its radius a circle on the floor keeps down the picture.
 *   radius 10 → 10 × √2 × 0.4472 ≈ 6.32 above and below its middle
 */
const CIRCLE_DOWN = Math.SQRT2 * ISO_DOWN;

/** The colour a solid's faces are filled with: the panel's own, so it hides what stands behind it. */
const FACE = "var(--canvas-elevated)";

/** The colour of a solid's sides, a shade off its face, so its depth shows. */
const SIDE = "var(--hairline-soft)";

/** A point in the scene: x and y along the floor, z up from it, in the picture's units. */
export type Spot = { x: number; y: number; z: number };

/** A point in the picture itself: x across, y down, in its units. */
export type Point = { x: number; y: number };

/**
 * Where a spot in the scene shows in the picture. Across is x less y. Down is x plus y, less
 * the height.
 *   (10, 0, 0) → (8.94, 4.47); (0, 10, 0) → (−8.94, 4.47); (0, 0, 10) → (0, −10)
 */
export function toPicture({ x, y, z }: Spot): Point {
	return { x: (x - y) * ISO_ACROSS, y: (x + y) * ISO_DOWN - z };
}

/**
 * The transform that takes a shape drawn flat around the origin and lays it on the floor at a
 * point in the picture. The shape's x runs down to the right and its y down to the left, both at
 * the slope of 1/2.
 *   at (46, 32): (10, 0) → (46 + 8.94, 32 + 4.47); (0, 10) → (46 − 8.94, 32 + 4.47)
 */
export function layDown({ x, y }: Point): string {
	return `matrix(${ISO_ACROSS} ${ISO_DOWN} ${-ISO_ACROSS} ${ISO_DOWN} ${x} ${y})`;
}

/** What it holds, drawn flat around the origin, laid on the floor at a spot in the scene. */
export function Flat({
	at,
	className,
	children,
}: {
	at: Spot;
	className?: string;
	children: ReactNode;
}) {
	return (
		<g transform={layDown(toPicture(at))} className={className}>
			{children}
		</g>
	);
}

/**
 * A square block with rounded corners, standing at a spot: its foot, its sides, and its top. Its
 * widest points are its left and right corners. Each lies half a diagonal from the middle, less
 * what the rounding cuts off, and level with the middle.
 *   size 22, radius 5 → (2 × (11 − 5) + 5 × √2) × 0.8944 ≈ 19.07 × 0.8944 ≈ 17.06 to each side
 */
export function Block({
	at,
	size,
	radius,
	height,
	className,
}: {
	/** Where the middle of its foot stands. */
	at: Spot;
	/** How long each side is, along the floor. */
	size: number;
	/** How round its corners are. */
	radius: number;
	/** How tall it stands. */
	height: number;
	/** Its stroke's colour, as a text colour. */
	className?: string;
}) {
	const foot = toPicture(at);
	const top = toPicture({ ...at, z: at.z + height });
	const reach = (2 * (size / 2 - radius) + radius * Math.SQRT2) * ISO_ACROSS;
	const face = { x: -size / 2, y: -size / 2, width: size, height: size, rx: radius };
	return (
		<g className={className}>
			<rect {...face} transform={layDown(foot)} fill={SIDE} />
			<Sides foot={foot} top={top} reach={reach} />
			<rect {...face} transform={layDown(top)} fill={FACE} />
		</g>
	);
}

/**
 * A cylinder standing at a spot: its foot, its sides, and its top. Its widest points are where
 * its ellipse is widest, level with its middle.
 *   radius 6 → 6 × 1.265 ≈ 7.59 to each side, 6 × 0.632 ≈ 3.79 above and below
 */
export function Cylinder({
	at,
	radius,
	height,
	className,
}: {
	/** Where the middle of its foot stands. */
	at: Spot;
	/** Its radius, along the floor. */
	radius: number;
	/** How tall it stands. */
	height: number;
	/** Its stroke's colour, as a text colour. */
	className?: string;
}) {
	const foot = toPicture(at);
	const top = toPicture({ ...at, z: at.z + height });
	const ellipse = { rx: radius * CIRCLE_ACROSS, ry: radius * CIRCLE_DOWN };
	return (
		<g className={className}>
			<ellipse cx={foot.x} cy={foot.y} {...ellipse} fill={SIDE} />
			<Sides foot={foot} top={top} reach={ellipse.rx} />
			<ellipse cx={top.x} cy={top.y} {...ellipse} fill={FACE} />
		</g>
	);
}

/**
 * A ball with its middle at a spot: its outline, and the front half of its equator in a fainter
 * grey. The outline is as wide as the equator, a floor circle of the same radius.
 *   radius 6.5 → outline radius 6.5 × 1.265 ≈ 8.22, equator 8.22 across by 4.11 down
 */
export function Ball({
	at,
	radius,
	className,
}: {
	/** Where its middle is. */
	at: Spot;
	/** Its radius, along the floor. */
	radius: number;
	/** Its stroke's colour, as a text colour. */
	className?: string;
}) {
	const middle = toPicture(at);
	const across = radius * CIRCLE_ACROSS;
	const down = radius * CIRCLE_DOWN;
	return (
		<g className={className}>
			<circle cx={middle.x} cy={middle.y} r={across} fill={FACE} />
			<path
				d={`M${middle.x - across} ${middle.y}A${across} ${down} 0 0 0 ${middle.x + across} ${middle.y}`}
				className="text-faint"
			/>
		</g>
	);
}

/**
 * The sides of a solid whose widest points lie `reach` to each side of its middle. It fills the
 * band from its top's middle down to its foot's middle, then draws the two upright edges. The
 * band covers the back half of the foot's outline, which the solid hides. The front half, below
 * the foot's middle, stays drawn as the sides' bottom edge.
 */
function Sides({ foot, top, reach }: { foot: Point; top: Point; reach: number }) {
	const left = foot.x - reach;
	const right = foot.x + reach;
	return (
		<>
			<path d={`M${left} ${top.y}H${right}V${foot.y}H${left}Z`} fill={SIDE} stroke="none" />
			<path d={`M${left} ${top.y}V${foot.y}M${right} ${top.y}V${foot.y}`} />
		</>
	);
}
