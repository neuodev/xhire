import type { CSSProperties } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/call/beats";
import { DISC, PAD, useLayout, WAVE } from "@/projects/explainer/components/call/layout";
import { question } from "@/projects/explainer/components/call/people";
import { Card } from "@/projects/explainer/components/card";
import { Wave } from "@/projects/explainer/components/interviews/wave";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { prose } from "@/projects/explainer/language";
import { Mark } from "@/shared/brand";
import { color, space, text } from "@/shared/theme";

/** The call card opens this many frames after "بيعمله", once the column has started closing up. */
const OPENS = 8;

/**
 * The call we follow, opened beside its row: the Xhire interviewer, its voice, a timer, and
 * the question it is asking about the CV beside it (right of it in landscape, under it in
 * portrait).
 */
export function Interviewer() {
	const frame = useCurrentFrame();
	const { call } = useLayout();
	const shown = progress({ frame, at: beats.focus + OPENS, frames: 10 });
	if (shown <= 0) return null;

	return (
		<>
			<Link shown={shown} />
			<Card
				lifted
				style={{
					position: "absolute",
					left: call.left,
					top: call.top + 16 * (1 - shown),
					width: call.width,
					height: call.height,
					padding: 0,
					boxSizing: "border-box",
					opacity: shown,
				}}
			>
				<Header />
				<Divider />
				<Disc />
				<Voice />
				<Question />
			</Card>
		</>
	);
}

/**
 * A short blue line from the focused row to its call, so the call reads as hers. It grows from
 * the row's edge, level with the rows' centre once they have closed up.
 */
function Link({ shown }: { shown: number }) {
	const { link, column } = useLayout();

	return (
		<div
			style={{
				position: "absolute",
				left: link.left,
				top: column.after - 1,
				width: link.width,
				height: 2,
				background: color("link"),
				transformOrigin: link.origin,
				scale: `${shown} 1`,
			}}
		/>
	);
}

/**
 * "Screening call" and the call's running time, centred above the divider: side by side in
 * landscape, stacked in the narrow portrait card. There "Screening call" (14 mono characters,
 * about 202 px) needs more than the 184 px between the card's paddings, so the stacked header
 * keeps only half of them: 248 - 2 x 16 = 216.
 */
function Header() {
	const { call } = useLayout();
	const stacked = call.header === "stack";
	const inset = stacked ? PAD / 2 : PAD;

	return (
		<div
			style={{
				position: "absolute",
				top: 0,
				left: inset,
				right: inset,
				whiteSpace: "nowrap",
				height: call.divider,
				display: "flex",
				flexDirection: stacked ? "column" : "row",
				direction: "ltr",
				alignItems: "center",
				justifyContent: stacked ? "center" : "space-between",
				gap: stacked ? space("xs") : 0,
				...text("mono-eyebrow"),
				color: color("mute"),
			}}
		>
			<span>Screening call</span>
			<Timer />
		</div>
	);
}

/**
 * The call's running time, sped up so it visibly runs: 0:00 on "بيعمله", about 9 minutes by
 * the scene's end (15 call seconds a frame; frame 60 of the scene shows 07:30).
 */
function Timer() {
	const frame = useCurrentFrame();
	const seconds = Math.max(0, frame - beats.focus) * 15;
	const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
	const rest = String(seconds % 60).padStart(2, "0");

	return <span style={{ color: color("ink") }}>{`${minutes}:${rest}`}</span>;
}

function Divider() {
	const { call } = useLayout();

	return (
		<div
			style={{
				position: "absolute",
				top: call.divider - 1,
				left: PAD,
				right: PAD,
				height: 2,
				background: color("hairline"),
			}}
		/>
	);
}

/** A box centred on the card's middle at height `y` from its top. */
function centred({
	card,
	y,
	width,
	height,
}: {
	card: number;
	y: number;
	width: number;
	height: number;
}): CSSProperties {
	return {
		position: "absolute",
		left: (card - width) / 2,
		top: y - height / 2,
		width,
		height,
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
	};
}

/** The Xhire interviewer: the white mark on an ink circle. */
function Disc() {
	const { call } = useLayout();

	return (
		<div
			style={{
				...centred({ card: call.width, y: call.disc, width: DISC.size, height: DISC.size }),
				borderRadius: "50%",
				background: color("ink"),
			}}
		>
			<Mark
				height={DISC.mark}
				inverted
			/>
		</div>
	);
}

/**
 * How loud Xhire is: it speaks from just before the first dot leaves to just after the second
 * lands on the CV, then listens.
 */
function level(frame: number): number {
	return interpolate(
		frame,
		[beats.first - 6, beats.first, beats.second + 6, beats.second + 12],
		[0, 1, 1, 0],
		clamp,
	);
}

function Voice() {
	const frame = useCurrentFrame();
	const { call } = useLayout();

	return (
		<div
			style={centred({ card: call.width, y: call.wave, width: call.width, height: WAVE.height })}
		>
			<Wave
				seed="call"
				bars={WAVE.bars}
				width={WAVE.bar}
				gap={WAVE.gap}
				height={WAVE.height}
				color={color("link")}
				level={level(frame)}
			/>
		</div>
	);
}

/**
 * What Xhire is asking about the second claim, in the film's language under its voice: one line
 * in landscape, two in the narrow portrait card ("الفريق كان فيه" over "كام واحد؟", "How big
 * was" over "the team?").
 */
function Question() {
	const frame = useCurrentFrame();
	const { call } = useLayout();
	const opacity = progress({ frame, at: beats.ask, frames: 6 });
	if (opacity <= 0) return null;

	const lines = split({ question: question(), after: call.question.breakAfter });
	const height = lines.length * 48;

	return (
		<div
			style={{
				...centred({
					card: call.width,
					y: call.question.y,
					width: call.width - PAD * 2,
					height,
				}),
				...prose("body-lg"),
				flexDirection: "column",
				color: color("body"),
				whiteSpace: "nowrap",
				opacity,
			}}
		>
			{lines.map((line) => (
				<Line
					key={line}
					line={line}
				/>
			))}
		</div>
	);
}

function Line({ line }: { line: string }) {
	return <span>{line}</span>;
}

/**
 * The question's lines: whole, or broken after its first `after` words.
 * Example: "الفريق كان فيه كام واحد؟" after 3 gives "الفريق كان فيه" and "كام واحد؟".
 */
function split({ question, after }: { question: string; after: number | null }): string[] {
	if (after === null) return [question];
	const words = question.split(" ");
	return [words.slice(0, after).join(" "), words.slice(after).join(" ")];
}
