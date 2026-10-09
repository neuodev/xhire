import type { CSSProperties } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/call/beats";
import { CALL, CARD, CENTRE_Y, SHORTLIST } from "@/projects/explainer/components/call/layout";
import { QUESTION } from "@/projects/explainer/components/call/people";
import { Card } from "@/projects/explainer/components/card";
import { Wave } from "@/projects/explainer/components/interviews/wave";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { Mark } from "@/shared/brand";
import { color, text } from "@/shared/theme";
import { arabic } from "@/shared/type";

// The call card opens this many frames after "بيعمله", once the column has started closing up.
const OPENS = 8;

// The call we follow, opened beside its row: the Xhire interviewer, its voice, a timer, and
// the question it is asking about the CV on its right.
export function Interviewer() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.focus + OPENS, frames: 10 });
	if (shown <= 0) return null;

	return (
		<>
			<Link shown={shown} />
			<Card
				lifted
				style={{
					position: "absolute",
					left: CALL.left,
					top: CARD.top + 16 * (1 - shown),
					width: CALL.width,
					height: CARD.height,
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

// A short blue line from the focused row to its call, so the call reads as hers.
function Link({ shown }: { shown: number }) {
	const left = SHORTLIST.x + SHORTLIST.width;

	return (
		<div
			style={{
				position: "absolute",
				left,
				top: CENTRE_Y - 1,
				width: CALL.left - left,
				height: 2,
				background: color("link"),
				transformOrigin: "left",
				scale: `${shown} 1`,
			}}
		/>
	);
}

// "Screening call" on the left and the call's running time on the right, centred above the
// divider.
function Header() {
	return (
		<div
			style={{
				position: "absolute",
				top: 0,
				left: CARD.pad,
				right: CARD.pad,
				height: CARD.divider,
				display: "flex",
				direction: "ltr",
				alignItems: "center",
				justifyContent: "space-between",
				...text("mono-eyebrow"),
				color: color("mute"),
			}}
		>
			<span>Screening call</span>
			<Timer />
		</div>
	);
}

// The call's running time, sped up so it visibly runs: 0:00 on "بيعمله", about 9 minutes by
// the scene's end (15 call seconds a frame; frame 60 of the scene shows 07:30).
function Timer() {
	const frame = useCurrentFrame();
	const seconds = Math.max(0, frame - beats.focus) * 15;
	const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
	const rest = String(seconds % 60).padStart(2, "0");

	return <span style={{ color: color("ink") }}>{`${minutes}:${rest}`}</span>;
}

function Divider() {
	return (
		<div
			style={{
				position: "absolute",
				top: CARD.divider - 1,
				left: CARD.pad,
				right: CARD.pad,
				height: 2,
				background: color("hairline"),
			}}
		/>
	);
}

// A box centred on the card's middle at height `y` from its top.
function centred({
	y,
	width,
	height,
}: {
	y: number;
	width: number;
	height: number;
}): CSSProperties {
	return {
		position: "absolute",
		left: (CALL.width - width) / 2,
		top: y - height / 2,
		width,
		height,
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
	};
}

// The Xhire interviewer: the white mark on an ink circle.
function Disc() {
	const { size, mark, y } = CALL.disc;

	return (
		<div
			style={{
				...centred({ y, width: size, height: size }),
				borderRadius: "50%",
				background: color("ink"),
			}}
		>
			<Mark
				height={mark}
				inverted
			/>
		</div>
	);
}

// How loud Xhire is: it speaks from just before the first dot leaves to just after the second
// lands on the CV, then listens.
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
	const { bars, bar, gap, height, y } = CALL.wave;

	return (
		<div style={centred({ y, width: CALL.width, height })}>
			<Wave
				seed="call"
				bars={bars}
				width={bar}
				gap={gap}
				height={height}
				color={color("link")}
				level={level(frame)}
			/>
		</div>
	);
}

// What Xhire is asking about the second claim, in Arabic under its voice.
function Question() {
	const frame = useCurrentFrame();
	const opacity = progress({ frame, at: beats.ask, frames: 6 });
	if (opacity <= 0) return null;

	return (
		<div
			style={{
				...centred({ y: CALL.question.y, width: CALL.width - CARD.pad * 2, height: 48 }),
				...arabic("body-lg"),
				color: color("body"),
				whiteSpace: "nowrap",
				opacity,
			}}
		>
			{QUESTION}
		</div>
	);
}
