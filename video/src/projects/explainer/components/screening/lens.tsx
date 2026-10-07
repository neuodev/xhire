import { interpolate, useCurrentFrame } from "remotion";
import { Mark } from "@/projects/explainer/components/brand";
import { float } from "@/projects/explainer/components/card";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/screening/beats";
import { LENS, RING } from "@/projects/explainer/components/screening/layout";
import { border, color } from "@/shared/theme";

// The Xhire mark inside a lifted white circle, settling in on "XHire". Every CV passes under it.
export function Lens() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.lens, frames: 14 });

	return (
		<div
			style={{
				position: "absolute",
				left: LENS.x - LENS.size / 2,
				top: LENS.y - LENS.size / 2,
				width: LENS.size,
				height: LENS.size,
				opacity: shown,
				scale: 0.9 + 0.1 * shown,
			}}
		>
			<div
				style={{
					width: "100%",
					height: "100%",
					boxSizing: "border-box",
					borderRadius: "50%",
					background: color("canvas-elevated"),
					border,
					boxShadow: float,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
				}}
			>
				<Mark height={96} />
			</div>
			<Ring frame={frame} />
		</div>
	);
}

// A thin blue ring around the lens that closes as the count reaches every applicant.
function Ring({ frame }: { frame: number }) {
	const read = interpolate(frame, [beats.count, beats.done], [0, 1], clamp);
	if (read <= 0) return null;

	const outer = LENS.size / 2 + RING.gap + RING.stroke;
	const size = outer * 2;

	return (
		<svg
			width={size}
			height={size}
			viewBox={`0 0 ${size} ${size}`}
			style={{ position: "absolute", left: LENS.size / 2 - outer, top: LENS.size / 2 - outer }}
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
