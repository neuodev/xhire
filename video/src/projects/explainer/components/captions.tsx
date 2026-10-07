import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { type Cue, cues, type Part } from "@/projects/explainer/captions";
import { ArabicLogo } from "@/projects/explainer/components/brand";
import { clamp } from "@/projects/explainer/components/motion";
import { arabic } from "@/projects/explainer/components/type";
import { color } from "@/shared/theme";

// Frames a line takes to fade in and out.
const FADE = 4;

// Captions sit on this line from the bottom edge; every scene keeps the strip below y 900 clear.
export const CAPTION_BOTTOM = 72;

// The narration, one short line at a time, in plain text above the bottom edge. A shared track
// over the whole film.
export function Captions() {
	const frame = useCurrentFrame();
	const cue = cues.find((candidate) => frame >= candidate.from && frame < candidate.to);
	if (!cue) return null;

	return (
		<AbsoluteFill
			style={{
				justifyContent: "flex-end",
				alignItems: "center",
				paddingBottom: CAPTION_BOTTOM,
				pointerEvents: "none",
			}}
		>
			<Line
				cue={cue}
				frame={frame}
			/>
		</AbsoluteFill>
	);
}

function Line({ cue, frame }: { cue: Cue; frame: number }) {
	const opacity = interpolate(
		frame,
		[cue.from, cue.from + FADE, cue.to - FADE, cue.to],
		[0, 1, 1, 0],
		clamp,
	);

	return (
		<div
			style={{
				...arabic("heading-md"),
				fontWeight: 500,
				color: color("ink"),
				display: "flex",
				alignItems: "center",
				whiteSpace: "pre",
				opacity,
			}}
		>
			{cue.show.map((part) => (
				<Piece
					key={keyOf(part)}
					part={part}
				/>
			))}
		</div>
	);
}

// A line never repeats a piece, so the piece itself is its key.
function keyOf(part: Part): string {
	if (typeof part === "string") return part;
	return part.logo;
}

// Text, or Xhire as its logo: in ink so the line stays one colour, sized to the text.
function Piece({ part }: { part: Part }) {
	if (typeof part === "string") return <span>{part}</span>;
	return <ArabicLogo height={38} />;
}
