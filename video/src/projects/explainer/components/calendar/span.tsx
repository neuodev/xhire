import { interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/calendar/beats";
import { span } from "@/projects/explainer/components/calendar/layout";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { color } from "@/shared/theme";

// "٧ أسابيع" over a thin bracket spanning all seven weeks, on "سبع"; both clear on "بقى".
export function Span() {
	const frame = useCurrentFrame();
	const enter = progress({ frame, at: beats.label, frames: 10 });
	const leave = interpolate(frame, [beats.gather - 2, beats.gather + 4], [1, 0], clamp);
	if (enter <= 0 || leave <= 0) return null;

	return (
		<div style={{ opacity: leave }}>
			<Label enter={enter} />
			<Bracket draw={progress({ frame, at: beats.label, frames: 14 })} />
		</div>
	);
}

function Label({ enter }: { enter: number }) {
	return (
		<div
			style={{
				...arabic("heading-lg"),
				position: "absolute",
				left: span.left,
				top: span.labelTop,
				width: span.width,
				textAlign: "center",
				color: color("ink"),
				opacity: enter,
				translate: `0 ${interpolate(enter, [0, 1], [16, 0])}px`,
			}}
		>
			{`${numeral(7)} أسابيع`}
		</div>
	);
}

// Drawn from the first week's end (right) towards the seventh, the way time runs here.
function Bracket({ draw }: { draw: number }) {
	const right = span.width - 1;
	const bottom = span.bracketHeight - 1;

	return (
		<svg
			width={span.width}
			height={span.bracketHeight}
			viewBox={`0 0 ${span.width} ${span.bracketHeight}`}
			style={{ position: "absolute", left: span.left, top: span.bracketTop }}
			aria-hidden
		>
			<path
				d={`M ${right} ${bottom} V 1 H 1 V ${bottom}`}
				fill="none"
				stroke={color("mute")}
				strokeWidth={2}
				strokeLinecap="round"
				strokeLinejoin="round"
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - draw}
			/>
		</svg>
	);
}
