import type { CSSProperties } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import { beats, leaving } from "@/projects/explainer/components/pipeline/beats";
import {
	BANKS,
	COLUMN,
	DOT,
	GATE_WIDTH,
	GATES,
	type Gate,
	LABELS,
	NAMES,
	NUMBERS,
	project,
	RIVER,
	TALL,
} from "@/projects/explainer/components/pipeline/layout";
import {
	BEST,
	PARTICLES,
	type Particle,
	spotAt,
} from "@/projects/explainer/components/pipeline/particles";
import { FRAMES, useFormat } from "@/projects/explainer/format";
import { color, space } from "@/shared/theme";
import { arabic, numeral } from "@/shared/type";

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

// The pipeline as a river: the applicants pour in on the right (portrait: at the top) and it
// narrows, stage by stage, to the best five on the left (portrait: at the bottom). Each stage
// shows how many are left and what they went through.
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
			{GATES.map((gate) => (
				<Row
					key={gate.id}
					gate={gate}
				/>
			))}
		</AbsoluteFill>
	);
}

// The river itself: the dashed stage guides behind it, the white water, the dots and the banks.
function Water() {
	const format = useFormat();
	const { width, height } = FRAMES[format];
	const banks = BANKS[format];

	return (
		<svg
			width={width}
			height={height}
			viewBox={`0 0 ${width} ${height}`}
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			<defs>
				<Reveal />
			</defs>
			<g clipPath="url(#pipeline-reveal)">
				{GATES.map((gate) => (
					<Guide
						key={gate.id}
						gate={gate}
					/>
				))}
				<path
					d={banks.water}
					fill={color("canvas-elevated")}
				/>
				{PARTICLES.map((particle) => (
					<Applicant
						key={particle.id}
						particle={particle}
					/>
				))}
				<Bank d={banks.first} />
				<Bank d={banks.second} />
			</g>
		</svg>
	);
}

// What is drawn so far, as a clip: everything left of the drawing's edge in landscape, and
// everything above it in portrait, where the river falls from the top.
function Reveal() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const { width, height } = FRAMES[format];
	const edge = revealed(frame);
	const below = project({ point: { x: edge, y: RIVER.middle }, format }).y;
	const wide = { x: edge, y: 0, width: Math.max(0, width - edge), height };
	const tall = { x: 0, y: 0, width, height: Math.max(0, below) };
	const shape = format === "landscape" ? wide : tall;

	return (
		<clipPath id="pipeline-reveal">
			<rect {...shape} />
		</clipPath>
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

// A dashed line from a stage's number to its label. The water hides it where it crosses. In
// portrait it runs across, from the river's middle to its row in the column.
function Guide({ gate }: { gate: Gate }) {
	const format = useFormat();
	if (format === "portrait") return <TallGuide gate={gate} />;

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

function TallGuide({ gate }: { gate: Gate }) {
	const y = project({ point: { x: gate.x, y: RIVER.middle }, format: "portrait" }).y;

	return (
		<line
			x1={TALL.middle}
			x2={COLUMN.right - COLUMN.width - space("xs")}
			y1={y}
			y2={y}
			stroke={color("faint")}
			strokeWidth={2}
			strokeDasharray="6 10"
		/>
	);
}

// One applicant in the stream (particles.ts). The five who make it are blue the whole way.
function Applicant({ particle }: { particle: Particle }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	const spot = spotAt({ particle, frame });
	if (!spot || spot.opacity <= 0) return null;
	const best = particle.fate === BEST;
	const shown = project({ point: spot, format });

	return (
		<circle
			cx={shown.x}
			cy={shown.y}
			r={(best ? BEST_SIZE : particle.size) * DOT[format]}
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
	const format = useFormat();
	const shown = progress({ frame, at: reaches(gate.x), frames: 12 });
	const box = {
		position: "absolute",
		left: gate.x - GATE_WIDTH / 2,
		width: GATE_WIDTH,
		textAlign: "center",
		opacity: shown,
		translate: `0 ${(1 - shown) * 12}px`,
	} satisfies CSSProperties;
	if (format === "portrait") return null;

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

// Portrait's label for a stage, in the column right of the river and centred on the gate:
// the count over the stage's name (layout.ts, NAMES), both flush with the column's river side
// so the guides all end the same distance from them. It comes in as the river reaches the
// gate. The shortlist's count is blue, like the five dots that make it.
function Row({ gate }: { gate: Gate }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	if (format === "landscape") return null;
	const shown = progress({ frame, at: reaches(gate.x), frames: 12 });
	const y = project({ point: { x: gate.x, y: RIVER.middle }, format }).y;
	const name = NAMES[gate.id];
	if (!name) throw new Error(`No portrait name for the ${gate.id} gate`);
	const tone = gate.id === "best" ? "link" : "ink";

	return (
		<div
			style={{
				position: "absolute",
				left: COLUMN.right - COLUMN.width,
				width: COLUMN.width,
				top: y - COLUMN.height / 2,
				height: COLUMN.height,
				display: "flex",
				flexDirection: "column",
				justifyContent: "center",
				textAlign: "end",
				opacity: shown,
				translate: `0 ${(1 - shown) * 12}px`,
			}}
		>
			<div style={{ ...arabic("heading-lg"), lineHeight: "64px", color: color(tone) }}>
				{numeral(gate.count)}
			</div>
			<div style={{ ...arabic("body-lg"), lineHeight: "40px", color: color("mute") }}>{name}</div>
		</div>
	);
}
