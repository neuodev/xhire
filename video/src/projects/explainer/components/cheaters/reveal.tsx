import type { ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { AREA } from "@/projects/explainer/components/cheaters/layout";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { useFormat } from "@/projects/explainer/format";
import { pick } from "@/projects/explainer/language";

type RevealProps = { from: number; until?: number; children: ReactNode };

/**
 * One piece of evidence in the reveal area: it slides in at `from` and carries on out as the
 * next one arrives at `until`. In landscape it comes from the right and leaves to the left, so
 * the reveals read right to left (the other way in English); in portrait it rises from below
 * and leaves at the top.
 */
export function Reveal({ from, until, children }: RevealProps) {
	const frame = useCurrentFrame();
	const format = useFormat();
	if (frame < from) return null;
	if (until !== undefined && frame >= until + 3) return null;

	const area = AREA[format];
	const enter = progress({ frame, at: from, frames: 7 });
	const leave = leaving({ frame, until });
	const slide = (1 - enter) * area.shift - leave * area.shift;
	const across = pick({ ar: slide, en: -slide });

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
				translate: { landscape: `${across}px 0px`, portrait: `0px ${slide}px` }[format],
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
