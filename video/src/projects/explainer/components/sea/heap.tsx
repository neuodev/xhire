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
import { focus, others, REACH, SIZE, type Spot } from "@/projects/explainer/components/sea/layout";
import { color } from "@/shared/theme";

// The caption strip starts at y 900: the heap fades out over the 60 px above it, so cards sink
// into the canvas there instead of being cut on a hard line.
const FLOOR = { fade: 840, end: 900 };
const FLOOR_MASK = `linear-gradient(to bottom, black ${FLOOR.fade}px, transparent ${FLOOR.end}px)`;

// How far the rest of the heap fades back while the camera is in close, so the one applicant
// stands out against the others without hiding them: at 0.4 they keep 60% of their ink.
const RECEDE = 0.4;

// The sea: 300 applicants rising into a heap, the camera diving into one and pulling back out.
export function Heap() {
	const frame = useCurrentFrame();
	const view = camera(frame);

	return (
		<svg
			width={1920}
			height={1080}
			viewBox="0 0 1920 1080"
			direction="ltr"
			style={{ position: "absolute", inset: 0, maskImage: FLOOR_MASK }}
			aria-hidden
		>
			<Patterns />
			<g transform={transform(view)}>
				<g opacity={1 - RECEDE * depth(view)}>
					{others.map((spot) => (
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

// Where a bundle is as it rises: from below the frame straight up to its spot, turning to its
// tilt as it settles. Null before it starts.
function rising({ spot, frame }: { spot: Spot; frame: number }): Rising | null {
	if (frame < spot.at) return null;
	const settled = progress({ frame, at: spot.at, frames: spot.travel });
	return { x: spot.x, y: spot.from + (spot.y - spot.from) * settled, tilt: spot.tilt * settled };
}

// Whether any of a bundle can be in the frame above the caption strip: its centre's distance
// from the frame is checked against its reach on screen. At the camera's closest that keeps
// only the dozen or so bundles around the focus.
function visible({ at, view }: { at: Rising; view: Camera }): boolean {
	const centre = project({ point: at, view });
	const reach = REACH * SIZE * view.scale;
	return (
		centre.x > -reach &&
		centre.x < 1920 + reach &&
		centre.y > -reach &&
		centre.y < FLOOR.end + reach
	);
}

// The camera scale from which bundles are drawn in full: at 1.5 a bundle is 212 px wide and
// its names 6 px tall, about where a bar and a word stop looking alike. The switch falls in the
// fastest part of the dive and the pull back.
const NEAR = 1.5;

function place(at: Rising): string {
	return `translate(${at.x} ${at.y}) rotate(${at.tilt}) scale(${SIZE})`;
}

function Placed({ spot, frame, view }: { spot: Spot; frame: number; view: Camera }) {
	const at = rising({ spot, frame });
	if (!at || !visible({ at, view })) return null;

	return (
		<g transform={place(at)}>
			<Bundle
				look={spot.look}
				far={view.scale < NEAR}
			/>
		</g>
	);
}

// DESIGN.md's floating shadow, lifting the focus off the heap while the camera is in close.
// In the bundle's units, each 1.25 screen px once the camera is all the way in.
function Lift({ strength }: { strength: number }) {
	return (
		<defs>
			<filter
				id="sea-lift"
				filterUnits="userSpaceOnUse"
				x={-480}
				y={-340}
				width={1020}
				height={660}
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

// The applicant the camera dives into, in its own spot of the heap, drawn last so nothing lies
// on it. Its CV pages slide out on "CVs", its GitHub activity fills in week by week from the
// right on "GitHub", its three projects appear from the right on "portfolios".
function Focus({ frame, view }: { frame: number; view: Camera }) {
	const at = rising({ spot: focus, frame });
	if (!at) return null;

	const alive: Alive = {
		fan: progress({ frame, at: beats.pages, frames: 16 }),
		// The rightmost week (col 19) starts first and each one to its left 0.75 frames later,
		// so the 20 weeks fill over 14 frames and 4 more to settle.
		week: (col) =>
			interpolate(
				frame,
				[
					beats.github + (GRID.cols - 1 - col) * 0.75,
					beats.github + (GRID.cols - 1 - col) * 0.75 + 4,
				],
				[0, 1],
				clamp,
			),
		// The rightmost project first, the other two 3 frames apart.
		thumb: (index) => progress({ frame, at: beats.portfolios + (2 - index) * 3, frames: 12 }),
	};

	return (
		<g transform={place(at)}>
			<Lift strength={depth(view)} />
			<g filter="url(#sea-lift)">
				<Live
					look={focus.look}
					alive={alive}
				/>
			</g>
		</g>
	);
}
