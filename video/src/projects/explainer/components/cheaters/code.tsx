import type { CSSProperties } from "react";
import { useCurrentFrame } from "remotion";
import { Card } from "@/projects/explainer/components/card";
import { Chip } from "@/projects/explainer/components/cheaters/chip";
import { CODE_WIDTH } from "@/projects/explainer/components/cheaters/layout";
import { Reveal } from "@/projects/explainer/components/cheaters/reveal";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { progress } from "@/projects/explainer/components/motion";
import { Highlighted } from "@/projects/explainer/components/syntax";
import { type Format, useFormat } from "@/projects/explainer/format";
import { pick } from "@/projects/explainer/language";
import { LucideFileCode, LucideSparkles, LucideX } from "@/shared/icons";
import { border, color, space, text } from "@/shared/theme";

/**
 * The take-home answer: generic code, a comment on every other line. `mark` orders the red
 * marks on the comment lines.
 */
const WIDE = [
	{ id: "intro", text: "// This function solves the problem efficiently", mark: 0 },
	{ id: "approach", text: "// It uses the best approach for performance", mark: 1 },
	{ id: "signature", text: "function solve(input: string[]): string[] {" },
	{ id: "init-note", text: "  // Initialize the result array", mark: 2 },
	{ id: "init", text: "  const result: string[] = [];" },
	{ id: "return-note", text: "  // Return the final result", mark: 3 },
	{ id: "return", text: "  return result;" },
	{ id: "close", text: "}" },
];

type Line = { id: string; text: string; mark?: number };

/**
 * The same answer for the portrait card, whose lines hold at most 41 characters: its 760 px
 * less 2 x 32 px of padding is 696 px, and a Geist Mono character at the code size (28 px) is
 * 0.6 em, 16.8 px wide. The two long comments wrap onto a second comment line, keeping their
 * mark, and the signature breaks the way Prettier breaks a long one.
 */
const NARROW: Line[] = [
	{ id: "intro", text: "// This function solves the", mark: 0 },
	{ id: "intro-end", text: "// problem efficiently", mark: 0 },
	{ id: "approach", text: "// It uses the best approach", mark: 1 },
	{ id: "approach-end", text: "// for performance", mark: 1 },
	{ id: "signature", text: "function solve(" },
	{ id: "parameter", text: "  input: string[]," },
	{ id: "result", text: "): string[] {" },
	{ id: "init-note", text: "  // Initialize the result array", mark: 2 },
	{ id: "init", text: "  const result: string[] = [];" },
	{ id: "return-note", text: "  // Return the final result", mark: 3 },
	{ id: "return", text: "  return result;" },
	{ id: "close", text: "}" },
];

const LINES: Record<Format, Line[]> = { landscape: WIDE, portrait: NARROW };

/** On "task": the candidate's solution, its tell-tale comments marked as written by AI. */
export function Code() {
	const format = useFormat();

	return (
		<Reveal
			from={beat.reveal.task}
			until={beat.reveal.interview}
		>
			<Card
				lifted
				style={{
					width: CODE_WIDTH[format],
					boxSizing: "border-box",
					padding: 0,
					overflow: "hidden",
					direction: "ltr",
				}}
			>
				<Header />
				<div style={{ padding: `${space("md")}px 0px` }}>
					{LINES[format].map((line) => (
						<CodeLine
							key={line.id}
							line={line}
						/>
					))}
				</div>
			</Card>
		</Reveal>
	);
}

/**
 * The file's name and what the review found: on one row in landscape; in portrait, where the
 * two do not fit side by side (about 233 + 16 + 500 px in 696), the findings go on a second
 * row under the name, on the right where landscape has them (Findings).
 */
const HEADER: Record<Format, CSSProperties> = {
	landscape: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
	portrait: { flexDirection: "column", alignItems: "stretch" },
};

function Header() {
	return (
		<div
			style={{
				display: "flex",
				...HEADER[useFormat()],
				padding: `${space("sm")}px ${space("md")}px`,
				borderBottom: border(),
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: space("xs") }}>
				<LucideFileCode
					size={32}
					color={color("mute")}
				/>
				<div style={{ ...text("code"), color: color("ink") }}>solution.ts</div>
			</div>
			<Findings />
		</div>
	);
}

/**
 * The findings' row in portrait opens just before the first chip settles in, so the header
 * never shows an empty row and the card makes room first: 16 px of air and the 56 px chips.
 */
const ROW = { gap: space("xs"), height: 56, frames: 8 };

function Findings() {
	const frame = useCurrentFrame();
	if (useFormat() === "landscape") return <Verdicts />;
	const open = progress({ frame, at: beat.flip.task + 2 - ROW.frames, frames: ROW.frames });

	return (
		<div style={{ height: open * (ROW.gap + ROW.height), overflow: "hidden" }}>
			<div style={{ paddingTop: ROW.gap }}>
				<Verdicts />
			</div>
		</div>
	);
}

/**
 * What the review found, from where the reader starts (the right in Arabic, the left in
 * English): written with AI (grey, not a fault in itself), then the fault, poor quality (red).
 */
function Verdicts() {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				gap: space("xs"),
				direction: pick({ ar: "rtl", en: "ltr" }),
			}}
		>
			<Chip
				icon={LucideSparkles}
				label={pick({ ar: "مكتوب بالـ AI", en: "Written with AI" })}
				at={beat.flip.task + 2}
				tone="neutral"
			/>
			<Chip
				icon={LucideX}
				label={pick({ ar: "جودة رديئة", en: "Poor quality" })}
				at={beat.poor}
			/>
		</div>
	);
}

/** One line of code. A comment line gets a red bar at its start and a faint red tint. */
function CodeLine({ line }: { line: Line }) {
	return (
		<div
			style={{
				...text("code"),
				position: "relative",
				whiteSpace: "pre",
				padding: `0px ${space("md")}px`,
				color: color("ink"),
			}}
		>
			<Marker mark={line.mark} />
			<Highlighted line={line.text} />
		</div>
	);
}

function Marker({ mark }: { mark?: number }) {
	const frame = useCurrentFrame();
	if (mark === undefined) return null;
	const shown = progress({ frame, at: beat.poor + mark * 2, frames: 6 });

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				opacity: shown,
				background: `${color("error")}0f`,
				borderLeft: `2px solid ${color("error")}`,
			}}
		/>
	);
}
