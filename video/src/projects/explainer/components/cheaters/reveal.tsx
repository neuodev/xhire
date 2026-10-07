import type { ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { area } from "@/projects/explainer/components/cheaters/layout";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";

type RevealProps = { from: number; until?: number; children: ReactNode };

// One piece of evidence in the left area: it slides in from the right at `from` and carries on
// to the left as the next one arrives at `until`, so the reveals read right to left.
export function Reveal({ from, until, children }: RevealProps) {
	const frame = useCurrentFrame();
	if (frame < from) return null;
	if (until !== undefined && frame >= until + 3) return null;

	const enter = progress({ frame, at: from, frames: 7 });
	const leave = leaving({ frame, until });

	return (
		<div
			style={{
				position: "absolute",
				left: area.left,
				top: area.top,
				width: area.width,
				height: area.height,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				opacity: enter * (1 - leave),
				translate: `${(1 - enter) * area.shift - leave * area.shift}px 0px`,
			}}
		>
			{children}
		</div>
	);
}

function leaving({ frame, until }: { frame: number; until?: number }): number {
	if (until === undefined) return 0;
	return interpolate(frame, [until - 3, until + 3], [0, 1], { ...clamp, easing: glide });
}
