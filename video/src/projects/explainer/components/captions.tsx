import type { CSSProperties } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { type Cue, cues, type Part } from "@/projects/explainer/captions";
import { clamp } from "@/projects/explainer/components/motion";
import { type Format, SAFE } from "@/projects/explainer/format";
import { currentLanguage, prose } from "@/projects/explainer/language";
import { ArabicLogo, Logo } from "@/shared/brand";
import { color } from "@/shared/theme";

/** Frames a line takes to fade in and out. */
const FADE = 4;

/**
 * Landscape captions sit on this line from the bottom edge; every scene keeps the strip below
 * y 900 clear.
 */
export const CAPTION_BOTTOM = 72;

/**
 * Portrait captions centre on this line, 60 px under the safe zone's bottom (y 1240), well
 * above the apps' descriptions and buttons.
 */
export const CAPTION = { y: SAFE.bottom + 60 };

/**
 * The narration, one short line at a time, in plain text: above the bottom edge in landscape,
 * just under the visuals in portrait. A shared track over the whole film.
 */
export function Captions({ format }: { format: Format }) {
	const frame = useCurrentFrame();
	const cue = cues[currentLanguage()][format].find(
		(candidate) => frame >= candidate.from && frame < candidate.to,
	);
	if (!cue) return null;

	return (
		<AbsoluteFill style={{ ...placement(format), alignItems: "center", pointerEvents: "none" }}>
			<Line
				cue={cue}
				frame={frame}
				format={format}
			/>
		</AbsoluteFill>
	);
}

function placement(format: Format) {
	if (format === "landscape") return { justifyContent: "flex-end", paddingBottom: CAPTION_BOTTOM };
	return { justifyContent: "flex-start", paddingTop: CAPTION.y - 32 };
}

type LineProps = { cue: Cue; frame: number; format: Format };

/**
 * How a line is set in each format. Portrait lines are bold with a soft shadow, the reels style,
 * and a fifth larger than heading-md (40 px) so they read on a phone: 48 px on 60. They keep to
 * the safe zone's 800 px width, and a line too long for it breaks into two balanced lines
 * rather than crossing its edges. Landscape keeps heading-md at its medium weight on one line.
 */
const SET: Record<Format, CSSProperties> = {
	landscape: { fontWeight: 500, whiteSpace: "pre" },
	portrait: {
		fontSize: 48,
		lineHeight: "60px",
		fontWeight: 700,
		textShadow: "0 2px 12px rgba(0, 0, 0, 0.18)",
		maxWidth: SAFE.right - SAFE.left,
		textAlign: "center",
		textWrap: "balance",
	},
};

/**
 * A line shorter than two fades fades in and out over less than half its length each, so the
 * fade's frames always rise. Example: a cue from 6 to 14 fades over 3.5 frames each way, 6 to
 * 9.5 and 10.5 to 14, where FADE (4) would give 6, 10, 10, 14.
 */
function Line({ cue, frame, format }: LineProps) {
	const fade = Math.min(FADE, (cue.to - cue.from - 1) / 2);
	const opacity = interpolate(
		frame,
		[cue.from, cue.from + fade, cue.to - fade, cue.to],
		[0, 1, 1, 0],
		clamp,
	);

	return (
		<div
			style={{
				...prose("heading-md"),
				...SET[format],
				color: color("ink"),
				opacity,
			}}
		>
			{cue.show.map((part) => (
				<Piece
					key={keyOf(part)}
					part={part}
					format={format}
				/>
			))}
		</div>
	);
}

/** A line never repeats a piece, so the piece itself is its key. */
function keyOf(part: Part): string {
	if (typeof part === "string") return part;
	return part.logo;
}

/**
 * Text, or Xhire as its logo in the caption's language: in ink so the line stays one colour,
 * sized to the text (a fifth larger in portrait, with it) and sitting in the line like a word.
 */
function Piece({ part, format }: { part: Part; format: Format }) {
	if (typeof part === "string") return <span>{part}</span>;
	const grow = format === "portrait" ? 1.2 : 1;
	const style = { display: "inline-block", verticalAlign: "middle" };
	if (currentLanguage() === "en") {
		return (
			<Logo
				height={34 * grow}
				style={style}
			/>
		);
	}
	return (
		<ArabicLogo
			height={38 * grow}
			style={style}
		/>
	);
}
