import { interpolate, useCurrentFrame } from "remotion";
import { Avatar, type Ring } from "@/projects/explainer/components/avatar";
import { clamp, ease, progress } from "@/projects/explainer/components/motion";
import {
	type Applicant,
	applicants,
	beat,
	CHOSEN,
	camera,
	interviewAt,
	onScreen,
	type Place,
	place,
	QUEUE,
} from "@/projects/explainer/components/queue/layout";
import { LucideX } from "@/shared/icons";
import { color } from "@/shared/theme";

// Frames between two applicants' entrances, front first.
const STAGGER = 0.8;

// The 300 applicants in one row, front at the right next to the team; only the ones inside
// the frame are drawn.
export function Line() {
	const frame = useCurrentFrame();
	const view = camera(frame);
	const visible = applicants.filter((applicant) =>
		onScreen(place({ view, position: applicant.position })),
	);

	return (
		<>
			{visible.map((applicant) => (
				<Person
					key={applicant.position}
					applicant={applicant}
					spot={place({ view, position: applicant.position })}
				/>
			))}
		</>
	);
}

// One applicant: in line, crossed out once interviewed, and ringed if they matter.
function Person({ applicant, spot }: { applicant: Applicant; spot: Place }) {
	const frame = useCurrentFrame();
	const at = beat.enter + 4 + Math.min(applicant.position, 24) * STAGGER;
	const shown = progress({ frame, at, frames: 10 });
	const lift = liftOf({ frame, position: applicant.position });

	return (
		<div
			style={{
				position: "absolute",
				left: spot.x - spot.size / 2,
				top: QUEUE.y - spot.size / 2 - lift * QUEUE.lift,
				width: spot.size,
				height: spot.size,
				display: "flex",
				opacity: shown,
				translate: `0 ${(1 - shown) * 16}px`,
			}}
		>
			<Avatar
				size={spot.size}
				shade={applicant.shade}
				ring={ringOf(applicant.position)}
				ringProgress={ringProgress({ frame, position: applicant.position })}
			/>
			<Rejected
				position={applicant.position}
				size={spot.size}
			/>
		</div>
	);
}

// How far out of the line an applicant has stepped, 0 to 1: only the one picked moves.
function liftOf({ frame, position }: { frame: number; position: number }): number {
	if (position !== CHOSEN) return 0;
	return progress({ frame, at: beat.chose, frames: 14 });
}

// Amber for the one picked as barely okay, blue for the best one, waiting far back.
function ringOf(position: number): Ring | undefined {
	if (position === CHOSEN) return "warning";
	if (position === QUEUE.best) return "link";
	return undefined;
}

// How much of that ring has drawn in, from its word.
function ringProgress({ frame, position }: { frame: number; position: number }): number {
	const at = position === CHOSEN ? beat.barely : beat.bestRing;
	return interpolate(frame, [at, at + 16], [0, 1], { ...clamp, easing: ease });
}

// A small red cross on the avatar's top corner once their interview is held and they are
// turned down. The one picked gets none.
function Rejected({ position, size }: { position: number; size: number }) {
	const frame = useCurrentFrame();
	if (position >= CHOSEN) return null;
	const at = interviewAt(position);
	if (frame < at) return null;
	const shown = progress({ frame, at, frames: 6 });
	const badge = size * 0.42;

	return (
		<div
			style={{
				position: "absolute",
				left: size * 0.14 - badge / 2,
				top: size * 0.14 - badge / 2,
				width: badge,
				height: badge,
				boxSizing: "border-box",
				borderRadius: "50%",
				border: `2px solid ${color("canvas")}`,
				background: color("error"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				opacity: interpolate(shown, [0, 0.4], [0, 1], clamp),
				scale: interpolate(shown, [0, 1], [0.5, 1], clamp),
			}}
		>
			<LucideX
				size={badge * 0.6}
				color={color("canvas-elevated")}
			/>
		</div>
	);
}
