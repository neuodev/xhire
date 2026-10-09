import { useCurrentFrame } from "remotion";
import { Card } from "@/projects/explainer/components/card";
import { Chip } from "@/projects/explainer/components/cheaters/chip";
import { area } from "@/projects/explainer/components/cheaters/layout";
import { Reveal } from "@/projects/explainer/components/cheaters/reveal";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { progress } from "@/projects/explainer/components/motion";
import { Highlighted } from "@/projects/explainer/components/syntax";
import { LucideFileCode, LucideSparkles, LucideX } from "@/shared/icons";
import { border, color, space, text } from "@/shared/theme";

// The take-home answer: generic code, a comment on every other line. `mark` orders the red
// marks on the comment lines.
export const LINES = [
	{ id: "intro", text: "// This function solves the problem efficiently", mark: 0 },
	{ id: "approach", text: "// It uses the best approach for performance", mark: 1 },
	{ id: "signature", text: "function solve(input: string[]): string[] {" },
	{ id: "init-note", text: "  // Initialize the result array", mark: 2 },
	{ id: "init", text: "  const result: string[] = [];" },
	{ id: "return-note", text: "  // Return the final result", mark: 3 },
	{ id: "return", text: "  return result;" },
	{ id: "close", text: "}" },
];

type Line = (typeof LINES)[number];

// On "task": the candidate's solution, its tell-tale comments marked as written by AI.
export function Code() {
	return (
		<Reveal
			from={beat.reveal.task}
			until={beat.reveal.interview}
		>
			<Card
				lifted
				style={{
					width: area.width,
					boxSizing: "border-box",
					padding: 0,
					overflow: "hidden",
					direction: "ltr",
				}}
			>
				<Header />
				<div style={{ padding: `${space("md")}px 0px` }}>
					{LINES.map((line) => (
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

function Header() {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				padding: `${space("sm")}px ${space("md")}px`,
				borderBottom: border,
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: space("xs") }}>
				<LucideFileCode
					size={32}
					color={color("mute")}
				/>
				<div style={{ ...text("code"), color: color("ink") }}>solution.ts</div>
			</div>
			<Verdicts />
		</div>
	);
}

// What the review found, from the right: written with AI (grey, not a fault in itself), then
// the fault, poor quality (red).
function Verdicts() {
	return (
		<div style={{ display: "flex", alignItems: "center", gap: space("xs"), direction: "rtl" }}>
			<Chip
				icon={LucideSparkles}
				label="مكتوب بالـ AI"
				at={beat.flip.task + 2}
				tone="neutral"
			/>
			<Chip
				icon={LucideX}
				label="جودة رديئة"
				at={beat.poor}
			/>
		</div>
	);
}

// One line of code. A comment line gets a red bar at its start and a faint red tint.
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
