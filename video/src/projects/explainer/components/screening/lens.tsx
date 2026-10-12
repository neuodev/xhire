import { interpolate, useCurrentFrame } from "remotion";
import { float } from "@/projects/explainer/components/card";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/screening/beats";
import { LENS_SIZE, RING, useLayout } from "@/projects/explainer/components/screening/layout";
import { Trace } from "@/projects/explainer/components/trace";
import { border, color } from "@/shared/theme";

/** Frames the lens takes to move from the middle of the frame to its place. */
const SETTLE = 14;

/** The mark's height inside the lens, as the still mark it used to hold. */
const MARK = 96;

/**
 * The Xhire mark inside a lifted white circle. The mark draws itself large and centred on bare
 * canvas on "فبنينا إكس هاير"; then the circle comes up behind it as it glides to its place and
 * working size, before the first CV reaches it. Every CV passes under it.
 * Example: halfway through the move its centre is at (1040, 420) and its scale 1.25 in
 * landscape; in portrait at (540, 652), since it starts right above where it ends.
 */
export function Lens() {
	const frame = useCurrentFrame();
	const { hero, lens } = useLayout();
	const settle = interpolate(frame, [beats.settle, beats.settle + SETTLE], [0, 1], {
		...clamp,
		easing: glide,
	});
	const mix = (from: number, to: number) => from + (to - from) * settle;

	return (
		<div
			style={{
				position: "absolute",
				left: mix(hero.x, lens.x) - LENS_SIZE / 2,
				top: mix(hero.y, lens.y) - LENS_SIZE / 2,
				width: LENS_SIZE,
				height: LENS_SIZE,
				scale: mix(hero.scale, 1),
			}}
		>
			<Circle settle={settle} />
			<div
				style={{
					position: "absolute",
					inset: 0,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Trace
					frame={frame}
					at={beats.lens}
					height={MARK}
				/>
			</div>
			<Ring frame={frame} />
		</div>
	);
}

/**
 * The lens's lifted white circle, coming up behind the mark (fill, hairline and shadow
 * together) as the mark moves into its place.
 */
function Circle({ settle }: { settle: number }) {
	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				boxSizing: "border-box",
				borderRadius: "50%",
				background: color("canvas-elevated"),
				border: border(),
				boxShadow: float(),
				opacity: settle,
			}}
		/>
	);
}

/** A thin blue ring around the lens that closes as the count reaches every applicant. */
function Ring({ frame }: { frame: number }) {
	const read = interpolate(frame, [beats.count, beats.done], [0, 1], clamp);
	if (read <= 0) return null;

	const outer = LENS_SIZE / 2 + RING.gap + RING.stroke;
	const size = outer * 2;

	return (
		<svg
			width={size}
			height={size}
			viewBox={`0 0 ${size} ${size}`}
			style={{ position: "absolute", left: LENS_SIZE / 2 - outer, top: LENS_SIZE / 2 - outer }}
			aria-hidden
		>
			<circle
				cx={outer}
				cy={outer}
				r={outer - RING.stroke / 2}
				fill="none"
				stroke={color("link")}
				strokeWidth={RING.stroke}
				strokeLinecap="round"
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - read}
				transform={`rotate(-90 ${outer} ${outer})`}
			/>
		</svg>
	);
}
