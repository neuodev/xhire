import { Easing, interpolate, useCurrentFrame } from "remotion";
import { GATE, LANE, SCAN } from "@/projects/explainer/components/assessment/layout";
import { span } from "@/projects/explainer/components/assessment/path";
import { STEPS, type Submission } from "@/projects/explainer/components/assessment/timing";
import { Mark } from "@/projects/explainer/components/brand";
import { clamp, ease } from "@/projects/explainer/components/motion";
import { border, color, radius } from "@/shared/theme";

const top = LANE - GATE.height / 2;
const outer = GATE.opening / 2 + GATE.post;

// Xhire's gate: two ink posts joined by a bar that carries the mark in a white tile. It rises
// into place as the scene opens; the cards pass under its bar, between its posts.
export function Gate() {
	const frame = useCurrentFrame();
	const enter = span({ frame, from: 0, to: 10, easing: ease });

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				opacity: enter,
				translate: `0 ${(1 - enter) * 24}px`,
			}}
		>
			<Bar
				left={GATE.x - outer}
				top={top}
				width={GATE.post}
				height={GATE.height}
			/>
			<Bar
				left={GATE.x + outer - GATE.post}
				top={top}
				width={GATE.post}
				height={GATE.height}
			/>
			<Bar
				left={GATE.x - outer}
				top={top}
				width={outer * 2}
				height={GATE.post}
			/>
			<Tile />
		</div>
	);
}

type BarProps = { left: number; top: number; width: number; height: number };

// One rounded ink bar of the gate.
function Bar({ left, top, width, height }: BarProps) {
	return (
		<div
			style={{
				position: "absolute",
				left,
				top,
				width,
				height,
				borderRadius: radius("pill"),
				background: color("ink"),
			}}
		/>
	);
}

// The mark in a white hairline tile, centred on the gate's bar.
function Tile() {
	return (
		<div
			style={{
				position: "absolute",
				left: GATE.x - GATE.tile / 2,
				top: top + GATE.post / 2 - GATE.tile / 2,
				width: GATE.tile,
				height: GATE.tile,
				boxSizing: "border-box",
				border,
				borderRadius: radius("sm"),
				background: color("canvas-elevated"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<Mark height={36} />
		</div>
	);
}

// A thin blue line sweeping across a card, right to left, as it settles in the gate.
export function ScanLine({ submission }: { submission: Submission }) {
	const frame = useCurrentFrame();
	const end = submission.at + 1;
	const start = end - STEPS.scan;
	if (frame < start || frame > end) return null;

	const sweep = span({ frame, from: start, to: end, easing: Easing.linear });
	const opacity = interpolate(frame, [start, start + 1, end - 1, end], [0, 1, 1, 0], clamp);

	return (
		<div
			style={{
				position: "absolute",
				left: GATE.x + SCAN.reach - 2 - 2 * SCAN.reach * sweep,
				top: LANE - SCAN.height / 2,
				width: 4,
				height: SCAN.height,
				borderRadius: radius("pill"),
				background: color("link"),
				opacity,
			}}
		/>
	);
}
