import type { CSSProperties } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import { beats, leaving } from "@/projects/explainer/components/pipeline/beats";
import {
	BOTTOM_BANK,
	GATE_WIDTH,
	GATES,
	type Gate,
	LABELS,
	NUMBERS,
	RIVER,
	TOP_BANK,
	WATER,
} from "@/projects/explainer/components/pipeline/layout";
import {
	PARTICLES,
	type Particle,
	spotAt,
} from "@/projects/explainer/components/pipeline/particles";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { color } from "@/shared/theme";

// The left edge of what is drawn so far: the river draws in from the right.
function revealed(frame: number): number {
	const drawn = progress({ frame, at: beats.river, frames: beats.draw });
	return interpolate(drawn, [0, 1], [RIVER.right + 20, RIVER.left - 40]);
}

// The first frame the drawing reaches `x`.
function reaches(x: number): number {
	const last = beats.river + beats.draw;
	const frames = Array.from({ length: last + 1 }, (_, frame) => frame);
	const found = frames.find((frame) => revealed(frame) <= x);
	if (found === undefined) return last;
	return found;
}

// The pipeline as a river: the applicants pour in on the right and it narrows, stage by stage,
// to the best five on the left. Each stage shows how many are left and what they went through.
export function River() {
	const frame = useCurrentFrame();
	const gone = leaving(frame);
	if (gone >= 1) return null;

	return (
		<AbsoluteFill style={{ opacity: 1 - gone, scale: 1 - 0.06 * gone }}>
			<Water />
			{GATES.map((gate) => (
				<Step
					key={gate.id}
					gate={gate}
				/>
			))}
		</AbsoluteFill>
	);
}

// The river itself: the dashed stage guides behind it, the white water, the dots and the banks.
function Water() {
	const frame = useCurrentFrame();
	const edge = revealed(frame);

	return (
		<svg
			width={1920}
			height={1080}
			viewBox="0 0 1920 1080"
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			<defs>
				<clipPath id="pipeline-reveal">
					<rect
						x={edge}
						y={0}
						width={Math.max(0, 1920 - edge)}
						height={1080}
					/>
				</clipPath>
			</defs>
			<g clipPath="url(#pipeline-reveal)">
				{GATES.map((gate) => (
					<Guide
						key={gate.id}
						gate={gate}
					/>
				))}
				<path
					d={WATER}
					fill={color("canvas-elevated")}
				/>
				{PARTICLES.map((particle) => (
					<Applicant
						key={particle.id}
						particle={particle}
					/>
				))}
				<Bank d={TOP_BANK} />
				<Bank d={BOTTOM_BANK} />
			</g>
		</svg>
	);
}

// One of the river's ink banks.
function Bank({ d }: { d: string }) {
	return (
		<path
			d={d}
			fill="none"
			stroke={color("ink")}
			strokeWidth={2}
			strokeLinejoin="round"
		/>
	);
}

// A dashed line from a stage's number to its label. The water hides it where it crosses.
function Guide({ gate }: { gate: Gate }) {
	return (
		<line
			x1={gate.x}
			x2={gate.x}
			y1={NUMBERS.top + NUMBERS.height + 8}
			y2={LABELS.top - 8}
			stroke={color("faint")}
			strokeWidth={2}
			strokeDasharray="6 10"
		/>
	);
}

// One applicant in the stream (particles.ts). The five who make it are blue the whole way.
function Applicant({ particle }: { particle: Particle }) {
	const frame = useCurrentFrame();
	const spot = spotAt({ particle, frame });
	if (!spot || spot.opacity <= 0) return null;
	const best = particle.fate === 3;

	return (
		<circle
			cx={spot.x}
			cy={spot.y}
			r={best ? BEST_SIZE : particle.size}
			fill={best ? color("link") : color(particle.tone)}
			opacity={spot.opacity}
		/>
	);
}

// The five are drawn a touch larger than the crowd.
const BEST_SIZE = 3.4;

// A stage's count above the river and its name under it, in as the river reaches it.
function Step({ gate }: { gate: Gate }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: reaches(gate.x), frames: 12 });
	const box = {
		position: "absolute",
		left: gate.x - GATE_WIDTH / 2,
		width: GATE_WIDTH,
		textAlign: "center",
		opacity: shown,
		translate: `0 ${(1 - shown) * 12}px`,
	} satisfies CSSProperties;

	return (
		<>
			<div
				style={{
					...arabic("heading-lg"),
					...box,
					top: NUMBERS.top,
					lineHeight: `${NUMBERS.height}px`,
					color: color("ink"),
				}}
			>
				{numeral(gate.count)}
			</div>
			<div
				style={{
					...arabic("body-md"),
					...box,
					top: LABELS.top,
					lineHeight: `${LABELS.height}px`,
					color: color("mute"),
				}}
			>
				{gate.label}
			</div>
		</>
	);
}
