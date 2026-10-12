import { interpolate, useCurrentFrame } from "remotion";
import type { Ring } from "@/projects/explainer/components/avatar";
import { type Applicant, applicants } from "@/projects/explainer/components/line/layout";
import { Person } from "@/projects/explainer/components/line/person";
import { clamp, ease, progress } from "@/projects/explainer/components/motion";
import { BEST, beats, PICKED, RING_STEP, SEEN } from "@/projects/explainer/components/picked/beats";
import { located } from "@/projects/explainer/components/picked/layout";
import { useFormat } from "@/projects/explainer/format";

/** Frames a ring takes to draw round. */
const DRAW = 12;

/** The whole line of 300 under the moving camera; only the people who show are drawn. */
export function Line() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const visible = applicants.filter(
		(applicant) => located({ format, frame, position: applicant.position }).shown > 0,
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

/**
 * One applicant: ringed if the team met them, stepping out if picked, ringed blue if the best.
 * The line is already standing when the scene opens, so it fades in whole rather than filing in.
 * In portrait they sit in a layer as strong as they show through the window.
 */
function InLine({ applicant }: { applicant: Applicant }) {
	const frame = useCurrentFrame();
	const { position } = applicant;
	const where = located({ format: useFormat(), frame, position });
	const ring = ringAt({ frame, position });

	return (
		<div style={{ opacity: where.shown }}>
			<Person
				spot={where}
				y={where.y}
				shade={applicant.shade}
				shown={progress({ frame, at: beats.enter, frames: 8 })}
				ring={ring?.tone}
				ringProgress={ring?.drawn}
			/>
		</div>
	);
}

type Ringed = { tone: Ring; drawn: number };

/**
 * The ring round an applicant at `frame`, if any:
 *   the few the team met: ink, swept front first on "وفي الآخر؟";
 *   the one picked: that ink ring gives way to amber, drawn round again on "ينفع";
 *   the best one, far back: blue, as the glide back settles.
 * Example: position 3's ink ring draws from `beats.seen + 6` over 12 frames.
 */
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
