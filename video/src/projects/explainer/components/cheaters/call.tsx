import type { ComponentType, ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { Card } from "@/projects/explainer/components/card";
import { Chip } from "@/projects/explainer/components/cheaters/chip";
import { Reveal } from "@/projects/explainer/components/cheaters/reveal";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import {
	LucideEyeOff,
	LucideMic,
	LucidePhoneOff,
	LucideSparkles,
	LucideVideo,
} from "@/shared/icons";
import type { IconProps } from "@/shared/icons/icon";
import { border, color, radius, space, text } from "@/shared/theme";
import { arabic } from "@/shared/type";

// The answer, word by word: the hidden AI writes it, the candidate reads it out just after.
const ANSWER = ["هحط", "cache", "قدام", "الـ", "database"];

// Frames between two words, and how far the spoken subtitle trails the AI's writing.
const PACE = 3;
const LAG = 6;

// When the hidden screen slides in, and when the AI starts typing once it has settled.
const HIDDEN = beat.flip.interview;
const TYPING = HIDDEN + 6;

const CONTROLS = [
	{ id: "mic", icon: LucideMic },
	{ id: "video", icon: LucideVideo },
	{ id: "leave", icon: LucidePhoneOff },
];

// Two panels side by side under a header row: the hidden screen on the left, the call on the
// right, centred in the reveal area (x 480..1440, y 216..784). The header holds a 56 px row
// for each panel's label (the "hidden" chip is 56 px tall) and 24 px of air above the panels,
// so the chip never touches its card: head 56 + 24 = 80.
const view = { width: 960, height: 568, head: 80, label: 56, panel: 460, gap: 40, pad: 24 };

// Inside the call: the candidate's tile, their avatar, the subtitle strip and the buttons.
const tile = { width: 412, height: 340, avatar: 160, subtitle: 396, control: 72 };

// Inside the hidden screen: the AI panel, centred, between faint bars of other windows.
const hidden = { bar: 16, ai: 168 };

// The dashed arrow, in view coordinates: from the end of the AI's line to the subtitle's edge.
const arrow = { fromX: 436, fromY: 352, toX: 532, toY: 392 };

const BARS = [
	{ id: "top", top: space("sm"), width: 300 },
	{ id: "under", top: space("sm") + 2 * hidden.bar, width: 220 },
	{ id: "above", bottom: space("sm") + 2 * hidden.bar, width: 260 },
	{ id: "bottom", bottom: space("sm"), width: 340 },
];

type Bar = (typeof BARS)[number];

// On "الإنترفيو": the call the interviewer sees on the right, and on the left the candidate's
// hidden screen, where an AI writes the answer they read out.
export function Call() {
	return (
		<Reveal from={beat.reveal.interview}>
			<div style={{ position: "relative", width: view.width, height: view.height }}>
				<Centred>
					<Seen />
					<Interview />
				</Centred>
				<Hidden />
				<Arrow />
			</div>
		</Reveal>
	);
}

// While the call is alone it sits in the middle of the view; as the hidden screen slides in on
// the left, it glides over to make room, settled before the AI starts typing and the arrow draws. Half the view's spare width: (460 + 40) / 2 = 250 px.
function Centred({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const aside = interpolate(frame, [HIDDEN - 4, HIDDEN + 6], [0, 1], { ...clamp, easing: glide });
	const shift = ((view.panel + view.gap) / 2) * (1 - aside);

	return (
		<div style={{ position: "absolute", inset: 0, translate: `${-shift}px 0px` }}>{children}</div>
	);
}

// The right panel's label: this side is what the interviewer gets.
function Seen() {
	return (
		<div
			style={{
				...arabic("label-sm"),
				position: "absolute",
				left: view.panel + view.gap,
				height: view.label,
				display: "flex",
				alignItems: "center",
				top: 0,
				width: view.panel,
				color: color("mute"),
			}}
		>
			اللي إنت شايفه
		</div>
	);
}

// The call: the candidate's tile with their spoken answer, and the buttons under it.
function Interview() {
	return (
		<Card
			lifted
			style={{
				position: "absolute",
				left: view.panel + view.gap,
				top: view.head,
				width: view.panel,
				height: view.height - view.head,
				boxSizing: "border-box",
				padding: view.pad,
			}}
		>
			<Tile />
			<Controls />
		</Card>
	);
}

function Tile() {
	return (
		<div
			style={{
				position: "relative",
				width: tile.width,
				height: tile.height,
				background: color("hairline-soft"),
				borderRadius: radius("sm"),
			}}
		>
			<div
				style={{
					position: "absolute",
					left: (tile.width - tile.avatar) / 2,
					top: space("xl"),
				}}
			>
				<Avatar
					size={tile.avatar}
					shade={2}
				/>
			</div>
			<Subtitle />
		</div>
	);
}

// What the candidate says, a beat behind the AI.
function Subtitle() {
	return (
		<div
			style={{
				...arabic("body-md"),
				position: "absolute",
				left: (tile.width - tile.subtitle) / 2,
				bottom: space("sm"),
				width: tile.subtitle,
				boxSizing: "border-box",
				padding: `${space("xxs")}px ${space("xs")}px`,
				borderRadius: radius("sm"),
				background: color("canvas-elevated"),
				border,
				textAlign: "center",
				whiteSpace: "nowrap",
			}}
		>
			<Words start={TYPING + LAG} />
		</div>
	);
}

// The call's buttons under the video; leaving stays grey, nothing here looks wrong.
function Controls() {
	return (
		<div
			style={{
				marginTop: view.pad,
				display: "flex",
				justifyContent: "center",
				gap: space("sm"),
			}}
		>
			{CONTROLS.map((control) => (
				<Control
					key={control.id}
					icon={control.icon}
				/>
			))}
		</div>
	);
}

function Control({ icon: Icon }: { icon: ComponentType<IconProps> }) {
	return (
		<div
			style={{
				width: tile.control,
				height: tile.control,
				borderRadius: radius("full"),
				border,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<Icon
				size={32}
				color={color("body")}
			/>
		</div>
	);
}

// The candidate's real screen, outlined in red and labelled hidden, sliding in from the left
// once the call is up.
function Hidden() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: HIDDEN, frames: 8 });

	return (
		<div
			style={{
				position: "absolute",
				left: 0,
				top: 0,
				width: view.panel,
				height: view.height,
				opacity: shown,
				translate: `${(shown - 1) * 48}px 0px`,
			}}
		>
			<div
				style={{
					position: "absolute",
					insetInlineStart: 0,
					top: 0,
					height: view.label,
					display: "flex",
					alignItems: "center",
				}}
			>
				<Chip
					icon={LucideEyeOff}
					label="مخفي عن الشاشة"
					at={HIDDEN + 4}
				/>
			</div>
			<Card
				lifted
				style={{
					position: "absolute",
					left: 0,
					top: view.head,
					width: view.panel,
					height: view.height - view.head,
					boxSizing: "border-box",
					padding: 0,
					border: `2px solid ${color("error")}`,
				}}
			>
				{BARS.map((bar) => (
					<Window
						key={bar.id}
						bar={bar}
					/>
				))}
				<Assistant />
			</Card>
		</div>
	);
}

// A faint bar standing in for another window on the candidate's screen.
function Window({ bar }: { bar: Bar }) {
	return (
		<div
			style={{
				position: "absolute",
				left: view.pad,
				top: bar.top,
				bottom: bar.bottom,
				width: bar.width,
				height: hidden.bar,
				borderRadius: radius("pill"),
				background: color("hairline-soft"),
			}}
		/>
	);
}

// The AI panel, typing the answer on one line.
function Assistant() {
	return (
		<div
			style={{
				position: "absolute",
				left: view.pad,
				right: view.pad,
				top: hidden.ai,
				padding: view.pad,
				borderRadius: radius("md"),
				background: color("canvas-elevated"),
				border: `2px solid ${color("error")}`,
			}}
		>
			<div style={{ display: "flex", alignItems: "center", gap: space("xxs") }}>
				<LucideSparkles
					size={28}
					color={color("error")}
				/>
				<div style={{ ...text("label-sm"), direction: "ltr", color: color("error") }}>AI</div>
			</div>
			<div
				style={{
					...arabic("body-md"),
					marginTop: space("xs"),
					whiteSpace: "nowrap",
				}}
			>
				<Words start={TYPING} />
			</div>
		</div>
	);
}

// A thin red dashed curve from the AI's line to the candidate's subtitle, drawn left to right
// while the first words travel across.
function Arrow() {
	const frame = useCurrentFrame();
	const drawn = progress({ frame, at: TYPING, frames: LAG + 2 });
	const middle = (arrow.fromX + arrow.toX) / 2;
	const reach = arrow.toX - arrow.fromX + 4;

	return (
		<svg
			width={view.width}
			height={view.height}
			style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}
			aria-hidden
		>
			<defs>
				<clipPath id="call-arrow">
					<rect
						x={arrow.fromX}
						y={arrow.fromY - 24}
						width={reach * drawn}
						height={arrow.toY - arrow.fromY + 48}
					/>
				</clipPath>
			</defs>
			<g
				clipPath="url(#call-arrow)"
				fill="none"
				stroke={color("error")}
				strokeWidth={2}
				strokeLinecap="round"
			>
				<path
					d={`M${arrow.fromX} ${arrow.fromY} C ${middle} ${arrow.fromY}, ${middle} ${arrow.toY}, ${arrow.toX} ${arrow.toY}`}
					strokeDasharray="8 8"
				/>
				<path
					d={`M${arrow.toX - 10} ${arrow.toY - 8} L${arrow.toX} ${arrow.toY} L${arrow.toX - 10} ${arrow.toY + 8}`}
				/>
			</g>
		</svg>
	);
}

// The answer with each word appearing in turn; hidden words keep their space, so nothing
// reflows as it types.
function Words({ start }: { start: number }) {
	return (
		<span>
			{ANSWER.map((entry, order) => (
				<Word
					key={entry}
					text={entry}
					at={start + order * PACE}
				/>
			))}
		</span>
	);
}

function Word({ text: value, at }: { text: string; at: number }) {
	const frame = useCurrentFrame();
	return <span style={{ opacity: progress({ frame, at, frames: 3 }) }}>{value} </span>;
}
