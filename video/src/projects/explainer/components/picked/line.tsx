import { interpolate, useCurrentFrame } from "remotion";
import type { Ring } from "@/projects/explainer/components/avatar";
import {
	type Applicant,
	applicants,
	LINE,
	onScreen,
	place,
} from "@/projects/explainer/components/line/layout";
import { Person } from "@/projects/explainer/components/line/person";
import { clamp, ease, progress } from "@/projects/explainer/components/motion";
import {
	BEST,
	beats,
	LIFT,
	PICKED,
	RING_STEP,
	SEEN,
} from "@/projects/explainer/components/picked/beats";
import { camera } from "@/projects/explainer/components/picked/camera";

// Frames a ring takes to draw round.
const DRAW = 12;

// The whole line of 300 under the moving camera; only the people inside the frame are drawn.
export function Line() {
	const frame = useCurrentFrame();
	const view = camera(frame);
	const visible = applicants.filter((applicant) =>
		onScreen(place({ view, position: applicant.position })),
	);

	return (
		<>
			{visible.map((applicant) => (
				<InLine
					key={applicant.position}
					applicant={applicant}
				/>
			))}
		</>
	);
}

// One applicant: ringed if the team met them, stepping up if picked, ringed blue if the best.
// The line is already standing when the scene opens, so it fades in whole rather than filing in.
function InLine({ applicant }: { applicant: Applicant }) {
	const frame = useCurrentFrame();
	const { position } = applicant;
	const spot = place({ view: camera(frame), position });
	const ring = ringAt({ frame, position });

	return (
		<Person
			spot={spot}
			y={LINE.y - liftOf({ frame, position }) * LIFT}
			shade={applicant.shade}
			shown={progress({ frame, at: beats.enter, frames: 8 })}
			ring={ring?.tone}
			ringProgress={ring?.drawn}
		/>
	);
}

// How far out of the line an applicant has stepped, 0 to 1: only the one picked moves.
function liftOf({ frame, position }: { frame: number; position: number }): number {
	if (position !== PICKED) return 0;
	return progress({ frame, at: beats.chose, frames: 14 });
}

type Ringed = { tone: Ring; drawn: number };

// The ring round an applicant at `frame`, if any:
//   the few the team met: ink, swept front first on "وفي الآخر؟";
//   the one picked: that ink ring gives way to amber, drawn round again on "ينفع";
//   the best one, far back: blue, as the glide back settles.
// Example: position 3's ink ring draws from `beats.seen + 6` over 12 frames.
function ringAt({ frame, position }: { frame: number; position: number }): Ringed | null {
	if (position === BEST) return { tone: "link", drawn: drawn({ frame, at: beats.bestRing }) };
	if (position >= SEEN) return null;
	if (position === PICKED && frame >= beats.will) {
		return { tone: "warning", drawn: drawn({ frame, at: beats.will }) };
	}
	return { tone: "ink", drawn: drawn({ frame, at: beats.seen + position * RING_STEP }) };
}

function drawn({ frame, at }: { frame: number; at: number }): number {
	return interpolate(frame, [at, at + DRAW], [0, 1], { ...clamp, easing: ease });
}
