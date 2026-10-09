import { interpolate, useCurrentFrame } from "remotion";
import { TRAVEL } from "@/projects/explainer/components/call/beats";
import { badge, VOICE } from "@/projects/explainer/components/call/layout";
import { CLAIMS } from "@/projects/explainer/components/call/people";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { color } from "@/shared/theme";

const SIZE = 16;

// The questions on their way: for each claim the call asks about, a blue dot leaves the right
// end of Xhire's voice and lands on that claim's badge, which then shows the verdict.
export function Dots() {
	return CLAIMS.map((claim, index) => (
		<Dot
			key={claim.label}
			index={index}
			asked={claim.asked}
		/>
	));
}

// One dot, in flight from `asked` for TRAVEL frames. It fades in over its first frame and out
// over its last, so it never sits on the voice or on the badge.
function Dot({ index, asked }: { index: number; asked: number | null }) {
	const frame = useCurrentFrame();
	if (asked === null) return null;
	const flown = interpolate(frame, [asked, asked + TRAVEL], [0, 1], clamp);
	if (flown <= 0 || flown >= 1) return null;

	const along = glide(flown);
	const to = badge(index);
	const x = interpolate(along, [0, 1], [VOICE.x, to.x]);
	const y = interpolate(along, [0, 1], [VOICE.y, to.y]);
	// With TRAVEL 7, one frame is 1/7 of the flight: full from the second frame to the last but one.
	const opacity = Math.min(1, flown * TRAVEL, (1 - flown) * TRAVEL);

	return (
		<div
			style={{
				position: "absolute",
				left: x - SIZE / 2,
				top: y - SIZE / 2,
				width: SIZE,
				height: SIZE,
				borderRadius: "50%",
				background: color("link"),
				opacity,
			}}
		/>
	);
}
