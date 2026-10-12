import type { ComponentType, ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { Card } from "@/projects/explainer/components/card";
import { Chip } from "@/projects/explainer/components/cheaters/chip";
import { Reveal } from "@/projects/explainer/components/cheaters/reveal";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { type Format, useFormat } from "@/projects/explainer/format";
import {
	currentLanguage,
	type Language,
	localized,
	pick,
	prose,
	translated,
} from "@/projects/explainer/language";
import {
	LucideEyeOff,
	LucideMic,
	LucidePhoneOff,
	LucideSparkles,
	LucideVideo,
} from "@/shared/icons";
import type { IconProps } from "@/shared/icons/icon";
import { border, color, radius, space, text } from "@/shared/theme";

/**
 * The answer, word by word: the hidden AI writes it, the candidate reads it out just after.
 * The English one is short enough for the subtitle's single line.
 */
const ANSWER = translated({
	ar: ["هحط", "cache", "قدام", "الـ", "database"],
	en: ["Add", "a", "cache", "layer"],
});

/** Frames between two words, and how far the spoken subtitle trails the AI's writing. */
const PACE = 3;
/** How far the spoken subtitle trails the AI's writing. */
const LAG = 6;

/** When the hidden screen slides in, and when the AI starts typing once it has settled. */
function hidden(): number {
	return beat.flip.interview;
}

/** When the AI starts typing, once the hidden screen has settled. */
function typing(): number {
	return hidden() + 6;
}

const CONTROLS = [
	{ id: "mic", icon: LucideMic },
	{ id: "video", icon: LucideVideo },
	{ id: "leave", icon: LucidePhoneOff },
];

/** A call button's size. */
const CONTROL = 72;

/** A box in view px, from the view's top left corner. */
type Box = { left: number; top: number; width: number; height: number };

/**
 * The view: the call, the hidden screen, and above each a 56 px row for its label (the "hidden"
 * chip is 56 px tall) with 24 px of air under it, so the chip never touches its card: head
 * 56 + 24 = 80.
 */
type View = {
	width: number;
	height: number;
	head: number;
	label: number;
	pad: number;
	/**
	 * The call's label row and card, and the hidden screen: its label and card together, the
	 * card `head` below the top.
	 */
	seen: Box;
	/** The call's card. */
	interview: Box;
	/** The hidden screen: its label and card together, the card `head` below the top. */
	hidden: Box;
	/**
	 * How far the call sits from its place while it is alone, centred in the view, and how far
	 * the hidden screen slides in from, each along x and y.
	 */
	alone: { x: number; y: number };
	/** How far the hidden screen slides in from, along x and y. */
	slide: { x: number; y: number };
	/** Inside the call: the candidate's tile, their avatar and its top, and the subtitle strip. */
	tile: { width: number; height: number; avatar: number; top: number; subtitle: number };
	/** The AI panel's top inside the hidden screen's card. */
	ai: number;
};

/**
 * Landscape: the two panels side by side, the hidden screen on the left and the call on the
 * right, centred in the reveal area (x 480 to 1440, y 216 to 784). Panels are 460 wide, 40
 * apart; alone, the call sits half the spare width, (460 + 40) / 2 = 250 px, further left.
 *
 * Portrait: the panels stacked, 760 wide, the call on top and the hidden screen 32 px under it,
 * centred in the safe zone (y 282 to 1218). The call card is its padding (24), a 280 px tile,
 * 24 px, the 72 px buttons and 24 px: 424, so the call and its label span y 0 to 504. The
 * hidden card is 320 tall, the AI panel (148: 2 x 24 padding, a 40 px heading, 16, a 40 px
 * line and 2 x 2 border) centred in it at 86, between the window bars (above it they end at
 * 24 + 16 + 16 + 16 = 72, below it they start at 320 - 72 = 248); with its label it spans y
 * 536 to 936. Alone, the call sits half the hidden part lower, (32 + 400) / 2 = 216 px. The
 * hidden screen rises only 16 px as it fades in, so it never dips past the safe zone's floor:
 * 282 + 936 + 16 = 1234, under 1240.
 *
 * English mirrors landscape: the call on the left (x 0), the hidden screen on the right
 * (x 500), which slides in from the right while the call glides left.
 */
const LANDSCAPE: Record<
	Language,
	Pick<View, "seen" | "interview" | "hidden" | "alone" | "slide">
> = {
	ar: {
		seen: { left: 500, top: 0, width: 460, height: 56 },
		interview: { left: 500, top: 80, width: 460, height: 488 },
		hidden: { left: 0, top: 0, width: 460, height: 568 },
		alone: { x: -250, y: 0 },
		slide: { x: -48, y: 0 },
	},
	en: {
		seen: { left: 0, top: 0, width: 460, height: 56 },
		interview: { left: 0, top: 80, width: 460, height: 488 },
		hidden: { left: 500, top: 0, width: 460, height: 568 },
		alone: { x: 250, y: 0 },
		slide: { x: 48, y: 0 },
	},
};

const VIEW = localized(
	(language): Record<Format, View> => ({
		landscape: {
			width: 960,
			height: 568,
			head: 80,
			label: 56,
			pad: 24,
			...LANDSCAPE[language],
			tile: { width: 412, height: 340, avatar: 160, top: space("xl"), subtitle: 396 },
			ai: 168,
		},
		portrait: {
			width: 760,
			height: 936,
			head: 80,
			label: 56,
			pad: 24,
			seen: { left: 0, top: 0, width: 760, height: 56 },
			interview: { left: 0, top: 80, width: 760, height: 424 },
			hidden: { left: 0, top: 536, width: 760, height: 400 },
			alone: { x: 0, y: 216 },
			slide: { x: 0, y: 16 },
			tile: { width: 712, height: 280, avatar: 160, top: space("sm"), subtitle: 560 },
			ai: 86,
		},
	}),
);

function useView(): View {
	return VIEW[useFormat()];
}

/**
 * The faint bars standing in for other windows on the candidate's screen, two above the AI
 * panel and two below it.
 */
const BAR = 16;

const BARS = [
	{ id: "top", top: space("sm"), width: 300 },
	{ id: "under", top: space("sm") + 2 * BAR, width: 220 },
	{ id: "above", bottom: space("sm") + 2 * BAR, width: 260 },
	{ id: "bottom", bottom: space("sm"), width: 340 },
];

type Bar = (typeof BARS)[number];

/**
 * On "الإنترفيو": the call the interviewer sees, and the candidate's hidden screen, where an AI
 * writes the answer they read out: on its left in landscape, under it in portrait.
 */
export function Call() {
	const view = useView();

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

/**
 * While the call is alone it sits in the middle of the view; as the hidden screen slides in,
 * it glides over to make room, settled before the AI starts typing and the arrow draws.
 */
function Centred({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const { alone } = useView();
	const aside = interpolate(frame, [hidden() - 4, hidden() + 6], [0, 1], {
		...clamp,
		easing: glide,
	});

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				translate: `${alone.x * (1 - aside)}px ${alone.y * (1 - aside)}px`,
			}}
		>
			{children}
		</div>
	);
}

/** The call's label: this side is what the interviewer gets. */
function Seen() {
	const { seen } = useView();

	return (
		<div
			style={{
				...prose("label-sm"),
				position: "absolute",
				...seen,
				display: "flex",
				alignItems: "center",
				color: color("mute"),
			}}
		>
			{pick({ ar: "اللي إنت شايفه", en: "What you see" })}
		</div>
	);
}

/** The call: the candidate's tile with their spoken answer, and the buttons under it. */
function Interview() {
	const { interview, pad } = useView();

	return (
		<Card
			lifted
			style={{
				position: "absolute",
				...interview,
				boxSizing: "border-box",
				padding: pad,
			}}
		>
			<Tile />
			<Controls />
		</Card>
	);
}

function Tile() {
	const { tile } = useView();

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
					top: tile.top,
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

/** What the candidate says, a beat behind the AI. */
function Subtitle() {
	const { tile } = useView();

	return (
		<div
			style={{
				...prose("body-md"),
				position: "absolute",
				left: (tile.width - tile.subtitle) / 2,
				bottom: space("sm"),
				width: tile.subtitle,
				boxSizing: "border-box",
				padding: `${space("xxs")}px ${space("xs")}px`,
				borderRadius: radius("sm"),
				background: color("canvas-elevated"),
				border: border(),
				textAlign: "center",
				whiteSpace: "nowrap",
			}}
		>
			<Words start={typing() + LAG} />
		</div>
	);
}

/** The call's buttons under the video; leaving stays grey, nothing here looks wrong. */
function Controls() {
	const { pad } = useView();

	return (
		<div
			style={{
				marginTop: pad,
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
				width: CONTROL,
				height: CONTROL,
				borderRadius: radius("full"),
				border: border(),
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

/**
 * The candidate's real screen, outlined in red and labelled hidden, sliding in once the call
 * is up: from the left in landscape, from below in portrait.
 */
function Hidden() {
	const frame = useCurrentFrame();
	const view = useView();
	const shown = progress({ frame, at: hidden(), frames: 8 });

	return (
		<div
			style={{
				position: "absolute",
				...view.hidden,
				opacity: shown,
				translate: `${(1 - shown) * view.slide.x}px ${(1 - shown) * view.slide.y}px`,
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
					label={pick({ ar: "مخفي عن الشاشة", en: "Hidden from you" })}
					at={hidden() + 4}
				/>
			</div>
			<Card
				lifted
				style={{
					position: "absolute",
					left: 0,
					top: view.head,
					width: view.hidden.width,
					height: view.hidden.height - view.head,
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

/**
 * Which side of the hidden screen the window bars start from: the left in landscape; the right
 * in portrait, clear of the arrow that runs up the left.
 */
const BAR_SIDE: Record<Format, "left" | "right"> = { landscape: "left", portrait: "right" };

/** A faint bar standing in for another window on the candidate's screen. */
function Window({ bar }: { bar: Bar }) {
	const format = useFormat();
	const { pad } = VIEW[format];

	return (
		<div
			style={{
				position: "absolute",
				[BAR_SIDE[format]]: pad,
				top: bar.top,
				bottom: bar.bottom,
				width: bar.width,
				height: BAR,
				borderRadius: radius("pill"),
				background: color("hairline-soft"),
			}}
		/>
	);
}

/** The AI panel, typing the answer on one line. */
function Assistant() {
	const { pad, ai } = useView();

	return (
		<div
			style={{
				position: "absolute",
				left: pad,
				right: pad,
				top: ai,
				padding: pad,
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
					...prose("body-md"),
					marginTop: space("xs"),
					whiteSpace: "nowrap",
				}}
			>
				<Words start={typing()} />
			</div>
		</div>
	);
}

/**
 * A thin red dashed line from the AI panel to the candidate's subtitle, drawn from the AI's end
 * while the first words travel across.
 */
function Arrow() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const { width, height } = VIEW[format];
	const drawn = progress({ frame, at: typing(), frames: LAG + 2 });
	const Path = ARROWS[format];

	return (
		<svg
			width={width}
			height={height}
			style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}
			aria-hidden
		>
			<g transform={mirror({ format, width })}>
				<Path drawn={drawn} />
			</g>
		</svg>
	);
}

/**
 * English mirrors the landscape arrow with the panels, so it runs from the AI panel on the
 * right to the subtitle on its left. The arrow is lines only, so a mirror draws it exactly.
 */
function mirror({ format, width }: { format: Format; width: number }): string {
	if (format === "portrait" || currentLanguage() === "ar") return "";
	return `translate(${width} 0) scale(-1 1)`;
}

/**
 * The arrow's ends, in view px.
 *   landscape  a curve from the AI line's end (436, 352) to the subtitle's left edge (532, 392),
 *              drawn left to right.
 *   portrait   straight up the left of both panels at x 150, clear of the call buttons (x 248
 *              to 512) and the window bars (from x 396): from the AI panel's top edge
 *              (536 + 80 + 86 = 702) to just under the subtitle, whose bottom is at
 *              80 + 24 + 280 - 24 = 360; drawn bottom to top.
 */
const ENDS = {
	landscape: { fromX: 436, fromY: 352, toX: 532, toY: 392 },
	portrait: { x: 150, fromY: 702, toY: 364 },
};

const ARROWS: Record<Format, ComponentType<{ drawn: number }>> = {
	landscape: Curve,
	portrait: Upward,
};

function Stroke({ clip, children }: { clip: string; children: ReactNode }) {
	return (
		<g
			clipPath={`url(#${clip})`}
			fill="none"
			stroke={color("error")}
			strokeWidth={2}
			strokeLinecap="round"
		>
			{children}
		</g>
	);
}

function Curve({ drawn }: { drawn: number }) {
	const { fromX, fromY, toX, toY } = ENDS.landscape;
	const middle = (fromX + toX) / 2;
	const reach = toX - fromX + 4;

	return (
		<>
			<defs>
				<clipPath id="call-arrow">
					<rect
						x={fromX}
						y={fromY - 24}
						width={reach * drawn}
						height={toY - fromY + 48}
					/>
				</clipPath>
			</defs>
			<Stroke clip="call-arrow">
				<path
					d={`M${fromX} ${fromY} C ${middle} ${fromY}, ${middle} ${toY}, ${toX} ${toY}`}
					strokeDasharray="8 8"
				/>
				<path d={`M${toX - 10} ${toY - 8} L${toX} ${toY} L${toX - 10} ${toY + 8}`} />
			</Stroke>
		</>
	);
}

function Upward({ drawn }: { drawn: number }) {
	const { x, fromY, toY } = ENDS.portrait;
	const reach = fromY - toY + 4;

	return (
		<>
			<defs>
				<clipPath id="call-arrow">
					<rect
						x={x - 24}
						y={fromY - reach * drawn}
						width={48}
						height={reach * drawn}
					/>
				</clipPath>
			</defs>
			<Stroke clip="call-arrow">
				<path
					d={`M${x} ${fromY} L${x} ${toY}`}
					strokeDasharray="8 8"
				/>
				<path d={`M${x - 8} ${toY + 10} L${x} ${toY} L${x + 8} ${toY + 10}`} />
			</Stroke>
		</>
	);
}

/**
 * The answer with each word appearing in turn; hidden words keep their space, so nothing
 * reflows as it types.
 */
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
