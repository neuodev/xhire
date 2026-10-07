import { useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/flood/beats";
import { progress } from "@/projects/explainer/components/motion";
import { arabic } from "@/projects/explainer/components/type";
import { color } from "@/shared/theme";

// "المشكلة في الحسبة" alone on the canvas, centred in the content area, with "الحسبة" marked
// in red as Ahmed says it.
export function Headline() {
	const frame = useCurrentFrame();
	if (frame < beats.headline) return null;
	const rise = progress({ frame, at: beats.headline, frames: 14 });

	return (
		<div
			style={{
				position: "absolute",
				insetInline: 0,
				top: 90,
				height: 790,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				opacity: rise,
				translate: `0 ${(1 - rise) * 40}px`,
			}}
		>
			<div
				style={{
					...arabic("display-xl"),
					color: color("ink"),
					scale: 1.5,
					whiteSpace: "nowrap",
				}}
			>
				المشكلة في <Sum />
			</div>
		</div>
	);
}

// "الحسبة", underlined from its start (the right) as Ahmed says the word.
function Sum() {
	const frame = useCurrentFrame();
	const drawn = progress({ frame, at: beats.sum, frames: 12 });

	return (
		<span style={{ position: "relative", display: "inline-block" }}>
			الحسبة
			<span
				style={{
					position: "absolute",
					insetInlineStart: 0,
					bottom: -16,
					width: `${drawn * 100}%`,
					height: 6,
					borderRadius: 3,
					background: color("error"),
				}}
			/>
		</span>
	);
}
