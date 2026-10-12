import { Easing, interpolate, interpolateColors, useCurrentFrame } from "remotion";
import { CARD, GATE, LANES, SCAN } from "@/projects/explainer/components/assessment/layout";
import { span } from "@/projects/explainer/components/assessment/path";
import {
	STEPS,
	type Submission,
	submissions,
} from "@/projects/explainer/components/assessment/timing";
import { clamp, ease } from "@/projects/explainer/components/motion";
import { type Format, useFormat } from "@/projects/explainer/format";
import { pick } from "@/projects/explainer/language";
import { Mark } from "@/shared/brand";
import { color, radius, space } from "@/shared/theme";

/**
 * The gate's frame: the card's size with `GATE.pad` of air on every side, 504 x 192, centred
 * on the gate's place in the format's lane.
 */
function frameOf(format: Format) {
	const { gate } = LANES[format];
	return {
		width: CARD.width + 2 * GATE.pad,
		height: CARD.height + 2 * GATE.pad,
		left: gate.x - CARD.width / 2 - GATE.pad,
		top: gate.y - CARD.height / 2 - GATE.pad,
	};
}

/**
 * The four corners, each an L of two strokes on the frame's outline, its outer corner rounded
 * as the frame's would be.
 */
const CORNERS = [
	{ id: "top-left", top: 0, left: 0 },
	{ id: "top-right", top: 0, right: 0 },
	{ id: "bottom-left", bottom: 0, left: 0 },
	{ id: "bottom-right", bottom: 0, right: 0 },
];

type Corner = (typeof CORNERS)[number];

/**
 * Xhire's gate: a scanner's viewfinder, four ink corners round the space a card fits in, behind
 * the cards so each one passes through it. As a card's verdict shows, the corners turn the
 * verdict's colour (blue for genuine work, red for poor work), a faint wash of it fills
 * the frame, and both settle back. It rises in as the scene opens.
 */
export function Gate() {
	const now = useCurrentFrame();
	const frame = frameOf(useFormat());
	const enter = span({ frame: now, from: 0, to: 10, easing: ease });
	const { tone, lit } = verdictAt(now);
	const edge = interpolateColors(lit, [0, 1], [color("ink"), tone]);

	return (
		<div
			style={{
				position: "absolute",
				left: frame.left,
				top: frame.top,
				width: frame.width,
				height: frame.height,
				borderRadius: radius("lg"),
				background: `${tone}${wash(lit)}`,
				opacity: enter,
				scale: 0.96 + 0.04 * enter,
			}}
		>
			{CORNERS.map((corner) => (
				<Bracket
					key={corner.id}
					corner={corner}
					edge={edge}
				/>
			))}
		</div>
	);
}

/**
 * The wash's alpha as two hex digits: up to 0x14 (8%) at full light.
 * Example: lit 0.5 gives "0a".
 */
function wash(lit: number): string {
	return Math.round(0x14 * lit)
		.toString(16)
		.padStart(2, "0");
}

function Bracket({ corner, edge }: { corner: Corner; edge: string }) {
	const { id, ...side } = corner;
	const stroke = `${GATE.stroke}px solid ${edge}`;
	const top = "top" in side;
	const left = "left" in side;

	return (
		<div
			style={{
				position: "absolute",
				...side,
				width: GATE.corner,
				height: GATE.corner,
				borderTop: top ? stroke : "none",
				borderBottom: top ? "none" : stroke,
				borderLeft: left ? stroke : "none",
				borderRight: left ? "none" : stroke,
				[`border${top ? "Top" : "Bottom"}${left ? "Left" : "Right"}Radius`]: radius("lg"),
			}}
		/>
	);
}

/**
 * The colour the frame shows on a frame, and how lit it is: full as a verdict lands, fading
 * back to the hairline over `GATE.glow` frames. Before any verdict it is plain.
 */
function verdictAt(now: number): { tone: string; lit: number } {
	const latest = submissions.filter((submission) => submission.at + 1 <= now).at(-1);
	if (!latest) return { tone: color("link"), lit: 0 };
	const lit = interpolate(
		now,
		[latest.at + 1, latest.at + 3, latest.at + 1 + GATE.glow],
		[0, 1, 0],
		clamp,
	);
	const tone = latest.verdict === "poor" ? color("error") : color("link");
	return { tone, lit };
}

/**
 * The gate's tab, sitting on the frame's top edge like a legend: Xhire's mark, so the viewer
 * knows whose check this is. Drawn over the cards, so a passing card never hides it.
 */
export function Tab() {
	const now = useCurrentFrame();
	const format = useFormat();
	const frame = frameOf(format);
	const enter = span({ frame: now, from: 0, to: 10, easing: ease });

	return (
		<div
			style={{
				position: "absolute",
				left: LANES[format].gate.x,
				top: frame.top,
				translate: `-50% ${-50 + (1 - enter) * 24}%`,
				height: GATE.tab,
				boxSizing: "border-box",
				display: "flex",
				alignItems: "center",
				paddingInline: space("sm"),
				borderRadius: radius("pill"),
				border: `2px solid ${color("hairline")}`,
				background: color("canvas-elevated"),
				opacity: enter,
				direction: "ltr",
			}}
		>
			<Mark height={28} />
		</div>
	);
}

/**
 * A thin blue line sweeping across the card in the gate as it settles, the way the lane runs:
 * right to left in Arabic, left to right in English.
 */
export function ScanLine({ submission }: { submission: Submission }) {
	const now = useCurrentFrame();
	const { gate } = LANES[useFormat()];
	const end = submission.at + 1;
	const start = end - STEPS.scan;
	if (now < start || now > end) return null;

	const sweep = span({ frame: now, from: start, to: end, easing: Easing.linear });
	const opacity = interpolate(now, [start, start + 1, end - 1, end], [0, 1, 1, 0], clamp);

	return (
		<div
			style={{
				position: "absolute",
				left: gate.x - 2 + pick({ ar: 1, en: -1 }) * SCAN.reach * (1 - 2 * sweep),
				top: gate.y - SCAN.height / 2,
				width: 4,
				height: SCAN.height,
				borderRadius: radius("pill"),
				background: color("link"),
				opacity,
			}}
		/>
	);
}
