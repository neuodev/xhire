import { interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/flood/beats";
import { APPLICANTS } from "@/projects/explainer/components/flood/layout";
import { clamp, ease, glide } from "@/projects/explainer/components/motion";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { color } from "@/shared/theme";

// Where "+300" sits in the post once it has settled (its centre, measured in Studio), and where
// it stands alone: the centre of the content area, twice the size.
const FROM = { x: 1588, y: 666, scale: 1 };
const TO = { x: 960, y: 485, scale: 2 };

// The plus's room, as in the post's count, so the two line up when one takes over.
const PLUS = 64;

// Frames the number takes to reach the centre, and to give way to the headline.
const GLIDE = 20;
const LEAVE = 10;

// "بس المشكلة ماكانتش في العدد": the post and its pile clear away and only "+300" stays,
// gliding to the centre. On "المشكلة في الحسبة" it shrinks and fades, leaving its place to the
// headline. It takes over from the post's own count on the same frame, at the same spot.
export function Tally() {
	const frame = useCurrentFrame();
	if (frame < beats.back || frame > beats.clear + LEAVE) return null;
	const moved = interpolate(frame, [beats.back, beats.back + GLIDE], [0, 1], {
		...clamp,
		easing: glide,
	});
	const left = interpolate(frame, [beats.clear, beats.clear + LEAVE], [0, 1], {
		...clamp,
		easing: ease,
	});

	return (
		<div
			style={{
				...arabic("display-xl"),
				position: "absolute",
				left: interpolate(moved, [0, 1], [FROM.x, TO.x], clamp),
				top: interpolate(moved, [0, 1], [FROM.y, TO.y], clamp),
				translate: "-50% -50%",
				scale: interpolate(moved, [0, 1], [FROM.scale, TO.scale], clamp) * (1 - left * 0.3),
				opacity: 1 - left,
				display: "flex",
				color: color("ink"),
				fontVariantNumeric: "tabular-nums",
			}}
		>
			<span style={{ width: PLUS, textAlign: "center" }}>+</span>
			<span>{numeral(APPLICANTS)}</span>
		</div>
	);
}
