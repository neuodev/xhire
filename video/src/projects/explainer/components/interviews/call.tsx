import type { ReactNode } from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import { Card } from "@/projects/explainer/components/card";
import { beats } from "@/projects/explainer/components/interviews/beats";
import {
	ALONE,
	CALL,
	CENTRE,
	FACE,
	INTERVIEWER,
	MINI,
} from "@/projects/explainer/components/interviews/layout";
import { Wave } from "@/projects/explainer/components/interviews/wave";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { Mark } from "@/shared/brand";
import { LucideLanguages, LucideMic, LucidePhoneOff, LucideVideo } from "@/shared/icons";
import { border, color, radius, space, text } from "@/shared/theme";
import { arabic } from "@/shared/type";

// The size the call shrinks to: as wide as the small call that takes over from it.
const SMALL = (MINI.width * ALONE) / CALL.width;

// The hand-over, one after the other so the two never show at once (their insides differ, and
// a cross-fade read as a double image): the big call fades out over the last frames of its
// shrink, then the small call fades in where it was.
export const handover = {
	out: { from: beats.small - 3, to: beats.small + 1 },
	in: { from: beats.small + 1, to: beats.small + 7 },
};

const TILE = { width: (CALL.width - CALL.pad * 2 - CALL.gap) / 2, height: CALL.tiles.height };

// The one video call with the Xhire interviewer: it is on from the cut, asks in Arabic, then
// in English, then shrinks to the centre and hands over to the small call.
export function Call() {
	const frame = useCurrentFrame();
	if (frame >= handover.out.to) return null;

	const enter = progress({ frame, at: 0, frames: 10 });
	const shrink = interpolate(frame, [beats.shrink, beats.small + 3], [1, SMALL], {
		...clamp,
		easing: glide,
	});
	const leave = interpolate(frame, [handover.out.from, handover.out.to], [1, 0], clamp);

	return (
		<div
			style={{
				position: "absolute",
				left: CENTRE.x - CALL.width / 2,
				top: CENTRE.y - CALL.height / 2,
				opacity: enter * leave,
				scale: String(shrink * interpolate(enter, [0, 1], [0.97, 1])),
			}}
		>
			<Card
				lifted
				style={{
					position: "relative",
					width: CALL.width,
					height: CALL.height,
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

// The two people in the call, side by side: the candidate on the right, the interviewer on
// the left.
function Tiles() {
	return (
		<div
			style={{
				position: "absolute",
				top: CALL.pad,
				left: CALL.pad,
				right: CALL.pad,
				height: CALL.tiles.height,
				display: "flex",
				flexDirection: "row",
				direction: "rtl",
				gap: CALL.gap,
			}}
		>
			<Candidate />
			<Interviewer />
		</div>
	);
}

// The candidate: a face on the soft grey, with her name in the corner.
function Candidate() {
	return (
		<div
			style={{
				...TILE,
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
					...arabic("label-sm"),
					position: "absolute",
					insetInlineStart: space("sm"),
					bottom: space("sm"),
					padding: `${space("xxs") / 2}px ${space("xs")}px`,
					background: color("canvas-elevated"),
					border,
					borderRadius: radius("pill"),
					color: color("ink"),
				}}
			>
				سارة
			</div>
		</div>
	);
}

// How loud the interviewer is: speaking while it asks each question, quiet in between.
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

// The Xhire interviewer: the white mark on an ink circle, with a voice that moves only while
// it speaks.
function Interviewer() {
	const frame = useCurrentFrame();

	return (
		<div
			style={{
				...TILE,
				boxSizing: "border-box",
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap: space("md"),
				background: color("canvas-elevated"),
				border,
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

// The interviewer's question as a subtitle, with its language beside it from "بالعربي". On
// "بالإنجليزي" both switch to English.
function Subtitle() {
	const frame = useCurrentFrame();
	const english = frame >= beats.english + 2;

	return (
		<div
			style={{
				position: "absolute",
				top: CALL.subtitle.top,
				left: CALL.pad,
				right: CALL.pad,
				height: CALL.subtitle.height,
				display: "flex",
				flexDirection: "row",
				direction: "rtl",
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

// The subtitle shows as the interviewer starts asking, and dips out and back in as it
// switches language.
function subtitle(frame: number): number {
	if (frame >= beats.english + 2) {
		return interpolate(frame, [beats.english + 2, beats.english + 8], [0, 1], clamp);
	}
	const shown = progress({ frame, at: beats.asks, frames: 8 });
	return shown * interpolate(frame, [beats.english - 2, beats.english + 2], [1, 0], clamp);
}

// The language chip. It holds its place from the start, so the question never shifts when it
// shows on "بالعربي".
function Language({ english }: { english: boolean }) {
	const frame = useCurrentFrame();
	const shown = english ? 1 : progress({ frame, at: beats.arabic, frames: 8 });

	return (
		<div
			style={{
				display: "flex",
				flexDirection: "row",
				alignItems: "center",
				gap: space("xxs"),
				height: CALL.subtitle.height - space("xxs"),
				padding: `0 ${space("xs")}px`,
				boxSizing: "border-box",
				border,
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

// The language's own name, each in its own script.
function LanguageName({ english }: { english: boolean }) {
	if (english) return <span style={{ ...text("label-sm"), direction: "ltr" }}>English</span>;
	return <span style={arabic("label-sm")}>عربي</span>;
}

// What the interviewer asks, about the candidate's own project.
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

// The call's controls: microphone and camera as hairline circles, and an ink pill to leave.
function Controls() {
	return (
		<div
			style={{
				position: "absolute",
				top: CALL.controls.top,
				left: CALL.pad,
				right: CALL.pad,
				height: CALL.controls.height,
				display: "flex",
				flexDirection: "row",
				direction: "rtl",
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

// A round control button.
function Round({ children }: { children: ReactNode }) {
	return (
		<div
			style={{
				width: CALL.controls.height,
				height: CALL.controls.height,
				boxSizing: "border-box",
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				border,
				borderRadius: "50%",
				background: color("canvas-elevated"),
			}}
		>
			{children}
		</div>
	);
}

// Leaving the call: ink, not red, since nothing has gone wrong.
function Leave() {
	return (
		<div
			style={{
				width: CALL.controls.height * 1.75,
				height: CALL.controls.height,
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
