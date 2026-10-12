import type { ReactNode } from "react";
import { Easing, Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { Card } from "@/projects/explainer/components/card";
import { beats } from "@/projects/explainer/components/flood/beats";
import { APPLICANTS, POST, POST_HEIGHT } from "@/projects/explainer/components/flood/layout";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { type Format, SAFE_CENTRE, useFormat } from "@/projects/explainer/format";
import { pick, prose, translated } from "@/projects/explainer/language";
import { LogosLinkedinIcon } from "@/shared/icons";
import { color, radius, space, text } from "@/shared/theme";
import { numeral } from "@/shared/type";

/** The plus that turns 300 into "more than 300": its glyph and the gap before the number. */
const PLUS = 64;

/** Ahmed's photo in the post's header. */
const PHOTO = 72;

/**
 * Ahmed's job post on LinkedIn: who posted it, the role, and how many have applied. It opens
 * alone in the middle, then, as the applicants start, grows its count and moves to make room
 * for the pile: right in landscape, up in portrait.
 */
export function Post() {
	const frame = useCurrentFrame();
	const format = useFormat();
	const post = POST[format];
	const enter = progress({ frame, at: 0, frames: 10 });
	const aside = interpolate(frame, [beats.aside, beats.aside + ASIDE_FRAMES], [0, 1], {
		...clamp,
		easing: glide,
	});
	const away = OFFSET[format]({ frame, aside, title: titleHeight(frame) });

	return (
		<Card
			lifted
			style={{
				position: "absolute",
				left: post.left,
				top: post.top,
				width: post.width,
				boxSizing: "border-box",
				opacity: enter,
				translate: `${away.x}px ${away.y + (1 - enter) * 24}px`,
			}}
		>
			<Header />
			<Title />
			<Count grown={aside} />
		</Card>
	);
}

/** Frames the post takes to glide aside and grow its count. */
const ASIDE_FRAMES = 20;

/**
 * The count's room under the title, which opens as the post moves aside, so the post never
 * shows an empty block before there's anything to count.
 */
const COUNT_HEIGHT = POST_HEIGHT.count;

type Moment = { frame: number; aside: number; title: number };

type Offset = (moment: Moment) => { x: number; y: number };

/**
 * How far the post sits from where it settles (POST), at a frame, `aside` being how far its
 * count has opened (0 to 1) and `title` how tall its title is so far (portrait only).
 */
const OFFSET: Record<Format, Offset> = {
	landscape: landscapeOffset,
	portrait: portraitOffset,
};

/**
 * Landscape: alone, the post is centred in the frame, and centred in the content area at its
 * shorter height; it glides to its place as its count opens: right in Arabic, left in English.
 */
function landscapeOffset({ aside }: { aside: number }) {
	const centred = { x: 960 - POST.landscape.width / 2 - POST.landscape.left, y: 110 };
	return {
		x: interpolate(aside, [0, 1], [centred.x, 0], clamp),
		y: interpolate(aside, [0, 1], [centred.y, 0], clamp),
	};
}

/** Frames the portrait post takes to rise to the top of the safe zone, from the first count. */
const RISE_FRAMES = 24;

/**
 * Portrait: the post stays centred in the safe zone while it is alone, as its title's lines
 * open and as its count opens, then rises to its place at the top as the CVs start to pile up
 * under it, so the post and the pile stay centred together. Its top when centred is 750 minus
 * half its height: 750 - 172 / 2 = 664 with only its header, 750 - 364 / 2 = 568 with the
 * whole title, 750 - 594 / 2 = 453 with the count open; it rises from there to 300.
 */
function portraitOffset({ frame, aside, title }: Moment) {
	const height = POST_HEIGHT.header + title + POST_HEIGHT.count * aside;
	const centred = SAFE_CENTRE.y - height / 2;
	const rise = interpolate(frame, [beats.count, beats.count + RISE_FRAMES], [0, 1], {
		...clamp,
		easing: glide,
	});
	return { x: 0, y: (centred - POST.portrait.top) * (1 - rise) };
}

function Count({ grown }: { grown: number }) {
	return (
		<div style={{ height: grown * COUNT_HEIGHT, overflow: "hidden" }}>
			<Divider />
			<Applicants />
		</div>
	);
}

/**
 * The room under the header for the title, in portrait, where each line opens as its first word
 * arrives, so the post never shows empty lines: 32 px of air and the first line's 80 on
 * "senior", the second line's 80 on "engineer". 0 before "senior", 192 from "engineer" on.
 */
const TITLE = { gap: space("md"), line: 80, frames: 8 };

function titleHeight(frame: number): number {
	const first = progress({ frame, at: beats.title.senior, frames: TITLE.frames });
	const second = progress({ frame, at: beats.title.engineer, frames: TITLE.frames });
	return (TITLE.gap + TITLE.line) * first + TITLE.line * second;
}

/** Who posted the job, as LinkedIn shows them. */
const POSTER = translated({
	ar: { name: "أحمد غيط", role: "شريك مؤسس، إكس هاير" },
	en: { name: "Ahmed Ghait", role: "Co-founder, Xhire" },
});

/**
 * Ahmed as the poster, with LinkedIn's glyph at the other end once the post is live. Its gap to
 * the title is the title's own in portrait (TITLE), so it opens with the first line.
 */
function Header() {
	const gap = { landscape: space("md"), portrait: 0 }[useFormat()];

	return (
		<div
			style={{
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				marginBottom: gap,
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
					alt={POSTER.name}
					style={{
						width: PHOTO,
						height: PHOTO,
						borderRadius: radius("full"),
						objectFit: "cover",
						display: "block",
					}}
				/>
				<div>
					<div style={{ ...prose("label-sm"), color: color("ink") }}>{POSTER.name}</div>
					<div style={{ ...prose("body-sm"), color: color("mute") }}>{POSTER.role}</div>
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

/**
 * The role, a word at a time as Ahmed says it. The lines are fixed, so nothing reflows. In
 * portrait they sit in a room that opens line by line (TITLE).
 */
function Title() {
	const frame = useCurrentFrame();
	if (useFormat() === "landscape") return <Lines />;

	return (
		<div style={{ height: titleHeight(frame), overflow: "hidden" }}>
			<div style={{ paddingTop: TITLE.gap }}>
				<Lines />
			</div>
		</div>
	);
}

function Lines() {
	return (
		<div
			style={{
				...text("heading-lg"),
				direction: "ltr",
				textAlign: pick({ ar: "right", en: "left" }),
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

/** How many have applied, entering with the first count and racing to "+300". */
function Applicants() {
	const frame = useCurrentFrame();
	const count = interpolate(frame, [beats.count, beats.full], [0, APPLICANTS], {
		...clamp,
		easing: Easing.in(Easing.cubic),
	});

	return (
		<div style={{ opacity: progress({ frame, at: beats.applicants, frames: 8 }) }}>
			<div style={{ ...prose("label-sm"), color: color("mute") }}>
				{pick({ ar: "المتقدمين", en: "Applicants" })}
			</div>
			<div
				style={{
					...prose("display-xl"),
					display: "flex",
					marginBlock: space("xxs"),
					color: color("ink"),
					fontVariantNumeric: "tabular-nums",
				}}
			>
				<Plus />
				<div>{numeral(count)}</div>
			</div>
			<Bar count={count} />
		</div>
	);
}

/** The line under the count, growing with it. */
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

/**
 * "+" before the number, where the reader starts (on its right in Arabic, its left in
 * English): it opens its own room,
 * moving the number along, once the count passes 300.
 */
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
