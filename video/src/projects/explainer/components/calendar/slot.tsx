import { interpolate, useCurrentFrame } from "remotion";
import { Mark } from "@/projects/explainer/components/brand";
import { beats, FLIGHT } from "@/projects/explainer/components/calendar/beats";
import { slot } from "@/projects/explainer/components/calendar/layout";
import { Card } from "@/projects/explainer/components/card";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { color, radius, space } from "@/shared/theme";

// The one calendar slot every interview gathers into: it opens on "بقى", its blue bar fills as
// the blocks pour in, and its title reads by "واحد".
export function Slot() {
	const frame = useCurrentFrame();
	const open = progress({ frame, at: beats.gather - 2, frames: 10 });
	if (open <= 0) return null;

	return (
		<Card
			lifted
			style={{
				position: "absolute",
				left: slot.centreX - slot.width / 2,
				top: slot.centreY - slot.height / 2,
				width: slot.width,
				height: slot.height,
				boxSizing: "border-box",
				paddingBlock: 0,
				paddingInline: space("2xl"),
				display: "flex",
				alignItems: "center",
				gap: space("md"),
				opacity: open,
				scale: interpolate(open, [0, 1], [0.96, 1]),
			}}
		>
			<Bar />
			<Title />
		</Card>
	);
}

// The start-edge bar, growing from its middle as the blocks land in it.
function Bar() {
	const frame = useCurrentFrame();
	const fill = interpolate(frame, [beats.gather + FLIGHT * 0.7, beats.land], [0, 1], clamp);

	return (
		<div
			style={{
				position: "absolute",
				insetInlineStart: slot.barInset,
				top: slot.barInset,
				bottom: slot.barInset,
				width: slot.barWidth,
				borderRadius: radius("pill"),
				background: color("link"),
				scale: `1 ${fill}`,
			}}
		/>
	);
}

// The Xhire mark and "50 interview، الساعة 2".
function Title() {
	const frame = useCurrentFrame();
	const enter = progress({ frame, at: beats.land - 6, frames: 8 });

	return (
		<>
			<Mark
				height={56}
				style={{ opacity: enter, flexShrink: 0 }}
			/>
			<div
				style={{
					...arabic("heading-lg"),
					color: color("ink"),
					whiteSpace: "nowrap",
					opacity: enter,
					translate: `0 ${interpolate(enter, [0, 1], [12, 0])}px`,
				}}
			>
				{`${numeral(50)} interview، الساعة ${numeral(2)}`}
			</div>
		</>
	);
}
