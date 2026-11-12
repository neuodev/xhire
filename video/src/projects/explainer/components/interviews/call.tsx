import type { ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { Card } from "@/projects/explainer/components/card";
import { beats } from "@/projects/explainer/components/interviews/beats";
import {
	ALONE,
	CALLS,
	CENTRES,
	FACE,
	INTERVIEWER,
	MINI,
} from "@/projects/explainer/components/interviews/layout";
import { Wave } from "@/projects/explainer/components/interviews/wave";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { type Format, useFormat } from "@/projects/explainer/format";
import { localized, pick, prose, reading } from "@/projects/explainer/language";
import { Mark } from "@/shared/brand";
import { LucideLanguages, LucideMic, LucidePhoneOff, LucideVideo } from "@/shared/icons";
import { border, color, radius, space, text } from "@/shared/theme";
import { arabic } from "@/shared/type";

/**
 * The size the call shrinks to: as wide as the small call that takes over from it.
 * Example: 300 / 1160 = 0.26 in landscape, 300 / 768 = 0.39 in portrait.
 */
function small(format: Format): number {
	return (MINI.width * ALONE) / CALLS[format].width;
}

/**
 * The hand-over, one after the other so the two never show at once (their insides differ, and
 * a cross-fade read as a double image): the big call fades out over the last frames of its
 * shrink, then the small call fades in where it was.
 */
export const handover = localized(() => ({
	out: { from: beats.small - 3, to: beats.small + 1 },
	in: { from: beats.small + 1, to: beats.small + 7 },
}));

/**
 * One person's tile: half the row inside the padding. Example: (1160 - 48 - 24) / 2 = 544 wide
 * in landscape, (768 - 48 - 24) / 2 = 348 in portrait.
 */
function useTile() {
	const call = CALLS[useFormat()];
	return { width: (call.width - call.pad * 2 - call.gap) / 2, height: call.tiles.height };
}

/**
 * The one video call with the Xhire interviewer: it is on from the cut, asks in Arabic, then
 * in English, then shrinks to the centre and hands over to the small call.
 */
export function Call() {
	const frame = useCurrentFrame();
	const format = useFormat();
	if (frame >= handover.out.to) return null;

	const call = CALLS[format];
	const centre = CENTRES[format];
	const enter = progress({ frame, at: 0, frames: 10 });
	const shrink = interpolate(frame, [beats.shrink, beats.small + 3], [1, small(format)], {
		...clamp,
		easing: glide,
	});
	const leave = interpolate(frame, [handover.out.from, handover.out.to], [1, 0], clamp);

	return (
		<div
			style={{
				position: "absolute",
				left: centre.x - call.width / 2,
				top: centre.y - call.height / 2,
				opacity: enter * leave,
				scale: String(shrink * interpolate(enter, [0, 1], [0.97, 1])),
			}}
		>
			<Card
				lifted
				style={{
					position: "relative",
					width: call.width,
					height: call.height,
					padding: 0,
					boxSizing: "border-box",
				}}
			>
				<Tiles />
				<Subtitle />
				<Controls />
			</Card>
		</div>
	);
}

/**
 * The two people in the call, side by side, the candidate first: the candidate on the right
 * and the interviewer on the left in Arabic, the other way in English.
 */
function Tiles() {
	const call = CALLS[useFormat()];

	return (
		<div
			style={{
				position: "absolute",
				top: call.pad,
				left: call.pad,
				right: call.pad,
				height: call.tiles.height,
				display: "flex",
				flexDirection: "row",
				direction: reading(),
				gap: call.gap,
			}}
		>
			<Candidate />
			<Interviewer />
		</div>
	);
}

/** The candidate: a face on the soft grey, with his name in the corner. */
function Candidate() {
	const tile = useTile();

	return (
		<div
			style={{
				...tile,
				position: "relative",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				background: color("hairline-soft"),
				borderRadius: radius("sm"),
			}}
		>
			<Avatar
				size={FACE}
				shade={1}
			/>
			<div
				style={{
					...prose("label-sm"),
					position: "absolute",
					insetInlineStart: space("sm"),
					bottom: space("sm"),
					padding: `${space("xxs") / 2}px ${space("xs")}px`,
					background: color("canvas-elevated"),
					border: border(),
					borderRadius: radius("pill"),
					color: color("ink"),
				}}
			>
				{pick({ ar: "جلال", en: "Galal" })}
			</div>
		</div>
	);
}

/** How loud the interviewer is: speaking while it asks each question, quiet in between. */
function voice(frame: number): number {
	const arabicQuestion = interpolate(
		frame,
		[beats.asks, beats.asks + 4, beats.asked - 4, beats.asked],
		[0, 1, 1, 0],
		clamp,
	);
	const englishQuestion = interpolate(
		frame,
		[beats.english, beats.english + 4, beats.answered - 4, beats.answered],
		[0, 1, 1, 0],
		clamp,
	);
	return Math.max(arabicQuestion, englishQuestion);
}

/**
 * The Xhire interviewer: the white mark on an ink circle, with a voice that moves only while
 * it speaks.
 */
function Interviewer() {
	const frame = useCurrentFrame();
	const tile = useTile();

	return (
		<div
			style={{
				...tile,
				boxSizing: "border-box",
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap: space("md"),
				background: color("canvas-elevated"),
				border: border(),
				borderRadius: radius("sm"),
			}}
		>
			<div
				style={{
					width: INTERVIEWER.size,
					height: INTERVIEWER.size,
					display: "flex",
					alignItems: "center",
					justifyContent: "center",
					borderRadius: "50%",
					background: color("ink"),
				}}
			>
				<Mark
					height={INTERVIEWER.mark}
					inverted
				/>
			</div>
			<Wave
				seed="interviewer"
				bars={7}
				width={10}
				gap={8}
				height={56}
				color={color("ink")}
				level={voice(frame)}
			/>
		</div>
	);
}

/**
 * The interviewer's question as a subtitle, with its language beside it (above it in
 * portrait) from "بالعربي". On "بالإنجليزي" both switch to English.
 */
function Subtitle() {
	const frame = useCurrentFrame();
	const call = CALLS[useFormat()];
	const english = frame >= beats.english + 2;

	return (
		<div
			style={{
				position: "absolute",
				top: call.subtitle.top,
				left: call.pad,
				right: call.pad,
				height: call.subtitle.height,
				display: "flex",
				flexDirection: call.subtitle.stacked ? "column" : "row",
				direction: reading(),
				alignItems: "center",
				justifyContent: "center",
				gap: space("xs"),
				opacity: subtitle(frame),
			}}
		>
			<Language english={english} />
			<Question english={english} />
		</div>
	);
}

/**
 * The subtitle shows as the interviewer starts asking, and dips out and back in as it
 * switches language.
 */
function subtitle(frame: number): number {
	if (frame >= beats.english + 2) {
		return interpolate(frame, [beats.english + 2, beats.english + 8], [0, 1], clamp);
	}
	const shown = progress({ frame, at: beats.asks, frames: 8 });
	return shown * interpolate(frame, [beats.english - 2, beats.english + 2], [1, 0], clamp);
}

/**
 * The language chip. It holds its place from the start, so the question never shifts when it
 * shows on "بالعربي".
 */
function Language({ english }: { english: boolean }) {
	const frame = useCurrentFrame();
	const call = CALLS[useFormat()];
	const shown = english ? 1 : progress({ frame, at: beats.arabic, frames: 8 });

	return (
		<div
			style={{
				display: "flex",
				flexDirection: "row",
				alignItems: "center",
				gap: space("xxs"),
				height: call.subtitle.chip,
				padding: `0 ${space("xs")}px`,
				boxSizing: "border-box",
				border: border(),
				borderRadius: radius("pill"),
				color: color("body"),
				opacity: shown,
			}}
		>
			<LucideLanguages
				size={24}
				color={color("body")}
			/>
			<LanguageName english={english} />
		</div>
	);
}

/**
 * The language's name: each in its own script in the Arabic film, both in English in the
 * English one.
 */
function LanguageName({ english }: { english: boolean }) {
	if (english) return <span style={{ ...text("label-sm"), direction: "ltr" }}>English</span>;
	return <span style={prose("label-sm")}>{pick({ ar: "عربي", en: "Arabic" })}</span>;
}

/** What the interviewer asks, about the candidate's own project. */
function Question({ english }: { english: boolean }) {
	if (english) {
		return (
			<span style={{ ...text("body-lg"), direction: "ltr", color: color("ink") }}>
				How did you scale your queue workers?
			</span>
		);
	}
	return (
		<span style={{ ...arabic("body-lg"), color: color("ink") }}>
			إزاي عملت الـ caching في مشروعك؟
		</span>
	);
}

/** The call's controls: microphone and camera as hairline circles, and an ink pill to leave. */
function Controls() {
	const call = CALLS[useFormat()];

	return (
		<div
			style={{
				position: "absolute",
				top: call.controls.top,
				left: call.pad,
				right: call.pad,
				height: call.controls.height,
				display: "flex",
				flexDirection: "row",
				direction: reading(),
				alignItems: "center",
				justifyContent: "center",
				gap: space("xs"),
			}}
		>
			<Round>
				<LucideMic
					size={28}
					color={color("ink")}
				/>
			</Round>
			<Round>
				<LucideVideo
					size={28}
					color={color("ink")}
				/>
			</Round>
			<Leave />
		</div>
	);
}

/** A round control button. */
function Round({ children }: { children: ReactNode }) {
	const { height } = CALLS[useFormat()].controls;

	return (
		<div
			style={{
				width: height,
				height,
				boxSizing: "border-box",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				border: border(),
				borderRadius: "50%",
				background: color("canvas-elevated"),
			}}
		>
			{children}
		</div>
	);
}

/** Leaving the call: ink, not red, since nothing has gone wrong. */
function Leave() {
	const { height } = CALLS[useFormat()].controls;

	return (
		<div
			style={{
				width: height * 1.75,
				height,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				borderRadius: radius("pill"),
				background: color("ink"),
			}}
		>
			<LucidePhoneOff
				size={28}
				color={color("canvas-elevated")}
			/>
		</div>
	);
}
