import { interpolate, useCurrentFrame } from "remotion";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/sea/beats";
import {
	type Alive,
	Bundle,
	GRID,
	Live,
	Patterns,
} from "@/projects/explainer/components/sea/bundle";
import {
	type Camera,
	camera,
	depth,
	project,
	transform,
} from "@/projects/explainer/components/sea/camera";
import { CAST, HEAPS, REACH, type Spot } from "@/projects/explainer/components/sea/layout";
import { type Format, useFormat } from "@/projects/explainer/format";
import { pick } from "@/projects/explainer/language";
import { color } from "@/shared/theme";

/**
 * How far the rest of the heap fades back while the camera is in close, so the one applicant
 * stands out against the others without hiding them: at 0.4 they keep 60% of their ink.
 */
const RECEDE = 0.4;

/** The sea: 300 applicants rising into a heap, the camera diving into one and pulling back out. */
export function Heap() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const view = camera({ frame, format });
	const { width, height } = HEAPS[format].frame;

	return (
		<svg
			width={width}
			height={height}
			viewBox={`0 0 ${width} ${height}`}
			direction="ltr"
			style={{ position: "absolute", inset: 0, maskImage: HEAPS[format].mask }}
			aria-hidden
		>
			<Patterns />
			<g transform={transform(view)}>
				<g opacity={1 - RECEDE * depth(view)}>
					{CAST[format].others.map((spot) => (
						<Placed
							key={spot.id}
							spot={spot}
							frame={frame}
							view={view}
						/>
					))}
				</g>
				<Focus
					frame={frame}
					view={view}
				/>
			</g>
		</svg>
	);
}

type Rising = { x: number; y: number; tilt: number };

/**
 * Where a bundle is as it rises: from below the frame straight up to its spot, turning to its
 * tilt as it settles. Null before it starts.
 */
function rising({ spot, frame }: { spot: Spot; frame: number }): Rising | null {
	if (frame < spot.at) return null;
	const settled = progress({ frame, at: spot.at, frames: spot.travel });
	return { x: spot.x, y: spot.from + (spot.y - spot.from) * settled, tilt: spot.tilt * settled };
}

/**
 * Whether any of a bundle can be in the frame (above the caption strip in landscape): its
 * centre's distance from the frame is checked against its reach on screen. At the camera's
 * closest that keeps only the dozen or so bundles around the focus.
 */
function visible({ at, view }: { at: Rising; view: Camera }): boolean {
	const heap = HEAPS[view.format];
	const centre = project({ point: at, view });
	const reach = REACH[view.format] * heap.size * view.scale;
	return (
		centre.x > -reach &&
		centre.x < heap.frame.width + reach &&
		centre.y > -reach &&
		centre.y < heap.bottom + reach
	);
}

/**
 * The on-screen size from which bundles are drawn in full: a bundle at 0.24 of its natural size
 * (in landscape 0.16 x 1.5, 212 px wide) has names 6 px tall, about where a bar and a word stop
 * looking alike. The switch falls in the fastest part of the dive and the pull back.
 */
const NEAR = 0.24;

function place({ at, format }: { at: Rising; format: Format }): string {
	return `translate(${at.x} ${at.y}) rotate(${at.tilt}) scale(${HEAPS[format].size})`;
}

function Placed({ spot, frame, view }: { spot: Spot; frame: number; view: Camera }) {
	const at = rising({ spot, frame });
	if (!at || !visible({ at, view })) return null;

	return (
		<g transform={place({ at, format: view.format })}>
			<Bundle
				look={spot.look}
				far={HEAPS[view.format].size * view.scale < NEAR}
			/>
		</g>
	);
}

/**
 * The region the focus's shadow is drawn in, in the bundle's own units: its extent (layout.ts)
 * and room for the deeper shadow, which falls 16 below and blurs 16 each way.
 *   landscape  x -480 to 540, y -340 to 320 around the extent x -420 to 462, y -282 to 240.
 *   portrait   x -280 to 282, y -565 to 585 around the extent x -220 to 222, y -505 to 505.
 */
const SHADE: Record<Format, { x: number; y: number; width: number; height: number }> = {
	landscape: { x: -480, y: -340, width: 1020, height: 660 },
	portrait: { x: -280, y: -565, width: 562, height: 1150 },
};

/**
 * DESIGN.md's floating shadow, lifting the focus off the heap while the camera is in close.
 * In the bundle's units, each 1.25 screen px once the camera is all the way in (0.9 in
 * portrait).
 */
function Lift({ strength, format }: { strength: number; format: Format }) {
	return (
		<defs>
			<filter
				id="sea-lift"
				filterUnits="userSpaceOnUse"
				{...SHADE[format]}
			>
				<feDropShadow
					dx={0}
					dy={4}
					stdDeviation={2}
					floodColor={color("ink")}
					floodOpacity={0.04 * strength}
				/>
				<feDropShadow
					dx={0}
					dy={16}
					stdDeviation={16}
					floodColor={color("ink")}
					floodOpacity={0.08 * strength}
				/>
			</filter>
		</defs>
	);
}

/**
 * The applicant the camera dives into, in its own spot of the heap, drawn last so nothing lies
 * on it. Its CV pages slide out on "CVs", its GitHub activity fills in week by week on
 * "GitHub", its three projects appear on "portfolios", each from where the reader starts: the
 * right in Arabic, the left in English.
 */
function Focus({ frame, view }: { frame: number; view: Camera }) {
	const { focus } = CAST[view.format];
	const at = rising({ spot: focus, frame });
	if (!at) return null;
	// How many places from the reader's first a column or a project is.
	// Example: in Arabic week col 19 (the rightmost) is 0th, col 0 is 19th; in English col 0 is 0th.
	const order = ({ index, count }: { index: number; count: number }) =>
		pick({ ar: count - 1 - index, en: index });

	const alive: Alive = {
		fan: progress({ frame, at: beats.pages, frames: 16 }),
		// The first week starts first and each one after it 0.75 frames later, so the 20 weeks
		// fill over 14 frames and 4 more to settle.
		week: (col) => {
			const start = beats.github + order({ index: col, count: GRID.cols }) * 0.75;
			return interpolate(frame, [start, start + 4], [0, 1], clamp);
		},
		// The first project first, the other two 3 frames apart.
		thumb: (index) =>
			progress({ frame, at: beats.portfolios + order({ index, count: 3 }) * 3, frames: 12 }),
	};

	return (
		<g transform={place({ at, format: view.format })}>
			<Lift
				strength={depth(view)}
				format={view.format}
			/>
			<g filter="url(#sea-lift)">
				<Live
					look={focus.look}
					alive={alive}
				/>
			</g>
		</g>
	);
}
