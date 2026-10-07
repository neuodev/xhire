import { interpolate, interpolateColors, useCurrentFrame } from "remotion";
import { FILL, FLIGHT, fillAt, flyAt } from "@/projects/explainer/components/calendar/beats";
import { type Block, blocks, cell, target } from "@/projects/explainer/components/calendar/layout";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { color, radius } from "@/shared/theme";

// The fifty interviews: they book the weeks in a sweep from right to left, then glide one
// after another into the single slot, turning Xhire blue on the way.
export function Blocks() {
	return (
		<>
			{blocks.map((block) => (
				<Interview
					key={block.id}
					block={block}
				/>
			))}
		</>
	);
}

function Interview({ block }: { block: Block }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: fillAt(block.order), frames: FILL });
	const start = flyAt(block.order);
	const flight = interpolate(frame, [start, start + FLIGHT], [0, 1], { ...clamp, easing: glide });
	if (shown <= 0 || flight >= 1) return null;

	const scale = interpolate(shown, [0, 1], [0.6, 1]) * interpolate(flight, [0, 1], [1, 0.5]);
	const opacity = shown * interpolate(flight, [0.6, 1], [1, 0], clamp);

	return (
		<div
			style={{
				position: "absolute",
				left: interpolate(flight, [0, 1], [block.x, target.x - cell.width / 2]),
				top: interpolate(flight, [0, 1], [block.y, target.y - cell.height / 2]),
				width: cell.width,
				height: cell.height,
				borderRadius: radius("sm") / 2,
				background: interpolateColors(flight, [0.2, 1], [color("ink"), color("link")]),
				scale,
				opacity,
			}}
		/>
	);
}
