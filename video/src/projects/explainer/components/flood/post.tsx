import type { ReactNode } from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Card } from "@/projects/explainer/components/card";
import { beats } from "@/projects/explainer/components/flood/beats";
import { APPLICANTS, POST } from "@/projects/explainer/components/flood/layout";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { LogosLinkedinIcon } from "@/shared/icons";
import { color, radius, space, text } from "@/shared/theme";

// The plus that turns 300 into "more than 300": its glyph and the gap before the number.
const PLUS = 64;

// Ahmed's photo in the post's header.
const PHOTO = 72;

// Ahmed's job post on LinkedIn: who posted it, the role, and how many have applied. It opens
// alone at the centre of the frame, then, as the applicants start, grows its count and glides
// right to make room for the pile.
export function Post() {
	const frame = useCurrentFrame();
	const enter = progress({ frame, at: 0, frames: 10 });
	const aside = interpolate(frame, [beats.aside, beats.aside + ASIDE_FRAMES], [0, 1], {
		...clamp,
		easing: glide,
	});
	const x = interpolate(aside, [0, 1], [CENTRED.x, 0], clamp);
	const y = interpolate(aside, [0, 1], [CENTRED.y, 0], clamp) + (1 - enter) * 24;

	return (
		<Card
			lifted
			style={{
				position: "absolute",
				left: POST.left,
				top: POST.top,
				width: POST.width,
				boxSizing: "border-box",
				opacity: enter,
				translate: `${x}px ${y}px`,
			}}
		>
			<Header />
			<Title />
			<Count grown={aside} />
		</Card>
	);
}

// Frames the post takes to glide aside and grow its count.
const ASIDE_FRAMES = 20;

// How far the post sits from its final place while it is alone: centred in the frame, and
// centred in the content area at its shorter height.
const CENTRED = { x: 960 - POST.width / 2 - POST.left, y: 110 };

// The count's room under the title, which opens as the post moves aside, so the post never
// shows an empty block before there's anything to count.
const COUNT_HEIGHT = 230;

function Count({ grown }: { grown: number }) {
	return (
		<div style={{ height: grown * COUNT_HEIGHT, overflow: "hidden" }}>
			<Divider />
			<Applicants />
		</div>
	);
}

// Ahmed as the poster, with LinkedIn's glyph at the other end once the post is live.
function Header() {
	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				marginBottom: space("md"),
			}}
		>
			<div
				style={{
					display: "flex",
					alignItems: "center",
					gap: space("xs"),
				}}
			>
				<Img
					src={staticFile("explainer/ahmed.png")}
					alt="أحمد غيط"
					style={{
						width: PHOTO,
						height: PHOTO,
						borderRadius: radius("full"),
						objectFit: "cover",
						display: "block",
					}}
				/>
				<div>
					<div style={{ ...arabic("label-sm"), color: color("ink") }}>أحمد غيط</div>
					<div style={{ ...arabic("body-sm"), color: color("mute") }}>شريك مؤسس، إكس هاير</div>
				</div>
			</div>
			<Linkedin />
		</div>
	);
}

function Linkedin() {
	const frame = useCurrentFrame();
	if (frame < beats.linkedin) return null;
	const live = progress({ frame, at: beats.linkedin, frames: 10 });

	return (
		<LogosLinkedinIcon
			size={44}
			style={{ display: "block", opacity: live, scale: interpolate(live, [0, 1], [0.6, 1], clamp) }}
		/>
	);
}

// The role, a word at a time as Ahmed says it. The lines are fixed, so nothing reflows.
function Title() {
	return (
		<div
			style={{
				...text("heading-lg"),
				direction: "ltr",
				textAlign: "right",
				color: color("ink"),
			}}
		>
			<div>
				<Word at={beats.title.senior}>Senior</Word> <Word at={beats.title.software}>Software</Word>
			</div>
			<div>
				<Word at={beats.title.engineer}>Engineer</Word>
			</div>
		</div>
	);
}

function Word({ at, children }: { at: number; children: ReactNode }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at, frames: 8 });

	return (
		<span
			style={{
				display: "inline-block",
				opacity: shown,
				translate: `0 ${(1 - shown) * 16}px`,
			}}
		>
			{children}
		</span>
	);
}

function Divider() {
	return (
		<div
			style={{
				height: 2,
				marginBlock: space("md"),
				background: color("hairline"),
			}}
		/>
	);
}

// How many have applied, entering with the first count and racing to "+300".
function Applicants() {
	const frame = useCurrentFrame();
	const count = interpolate(frame, [beats.count, beats.full], [0, APPLICANTS], {
		...clamp,
		easing: Easing.in(Easing.cubic),
	});

	return (
		<div style={{ opacity: progress({ frame, at: beats.applicants, frames: 8 }) }}>
			<div style={{ ...arabic("label-sm"), color: color("mute") }}>المتقدمين</div>
			<div
				style={{
					...arabic("display-xl"),
					display: "flex",
					marginBlock: space("xxs"),
					color: color("ink"),
					fontVariantNumeric: "tabular-nums",
					opacity: handedOver(frame),
				}}
			>
				<Plus />
				<div>{numeral(count)}</div>
			</div>
			<Bar count={count} />
		</div>
	);
}

// The count hides on the frame the centred "+300" (tally.tsx) takes over from it.
function handedOver(frame: number): number {
	if (frame >= beats.back) return 0;
	return 1;
}

// The line under the count, growing with it.
function Bar({ count }: { count: number }) {
	return (
		<div
			style={{
				width: `${(count / APPLICANTS) * 100}%`,
				height: 4,
				borderRadius: radius("pill"),
				background: color("ink"),
			}}
		/>
	);
}

// "+" before the number, on its right where an Arabic reader starts: it opens its own room,
// moving the number along, once the count passes 300.
function Plus() {
	const frame = useCurrentFrame();
	const more = progress({ frame, at: beats.plus, frames: 10 });

	return (
		<div
			style={{
				width: more * PLUS,
				flexShrink: 0,
				overflow: "hidden",
				opacity: more,
			}}
		>
			<div style={{ width: PLUS, textAlign: "center" }}>+</div>
		</div>
	);
}
