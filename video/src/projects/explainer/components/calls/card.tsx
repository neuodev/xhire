import { useCurrentFrame } from "remotion";
import { beats, elapsed, live } from "@/projects/explainer/components/calls/beats";
import { LAYOUT } from "@/projects/explainer/components/calls/layout";
import { LucidePhone } from "@/projects/explainer/components/calls/phone";
import { seated } from "@/projects/explainer/components/calls/seat";
import { Card } from "@/projects/explainer/components/card";
import { Wave } from "@/projects/explainer/components/interviews/wave";
import { progress } from "@/projects/explainer/components/motion";
import { useFormat } from "@/projects/explainer/format";
import { border, color, space, text } from "@/shared/theme";

/**
 * A screening call is 15 minutes, the usual length in the cost model (`callMinutes` in
 * web/src/cost/call.ts).
 */
const MINUTES = 15;

/**
 * The screening call card, on the right in landscape and in the middle in portrait: its label,
 * an empty dashed seat the next person sits in, their voice and the call's clock. It rises in
 * on "وبعدها".
 */
export function CallCard() {
	const frame = useCurrentFrame();
	const { card } = LAYOUT[useFormat()];
	const shown = progress({ frame, at: beats.card, frames: 12 });

	return (
		<div
			style={{
				position: "absolute",
				left: card.x,
				top: card.y,
				opacity: shown,
				translate: `0 ${(1 - shown) * 16}px`,
			}}
		>
			<Card
				lifted
				style={{
					position: "relative",
					width: card.width,
					height: card.height,
					padding: 0,
					boxSizing: "border-box",
				}}
			>
				<Header />
				<Seat />
				<Voice />
				<Clock />
			</Card>
		</div>
	);
}

/** "screening call" with a phone, over a hairline. Latin, so it reads left to right. */
function Header() {
	const { header } = LAYOUT[useFormat()];

	return (
		<div
			style={{
				...text("mono-eyebrow"),
				position: "absolute",
				inset: 0,
				bottom: "auto",
				height: header,
				boxSizing: "border-box",
				padding: `0 ${space("md")}px`,
				display: "flex",
				alignItems: "center",
				justifyContent: "space-between",
				direction: "ltr",
				color: color("mute"),
				borderBottom: border(),
			}}
		>
			screening call
			<LucidePhone
				size={28}
				color={color("mute")}
			/>
		</div>
	);
}

/** The empty seat: a dashed circle, hidden while someone sits in it. */
function Seat() {
	const frame = useCurrentFrame();
	const { card, seat } = LAYOUT[useFormat()];
	if (seated(frame)) return null;
	const box = seat.radius * 2 + 4;

	return (
		<svg
			width={box}
			height={box}
			style={{
				position: "absolute",
				left: seat.x - card.x - box / 2,
				top: seat.y - card.y - box / 2,
			}}
			aria-hidden
		>
			<circle
				cx={box / 2}
				cy={box / 2}
				r={seat.radius}
				fill="none"
				stroke={color("hairline")}
				strokeWidth={3}
				strokeDasharray="8 8"
			/>
		</svg>
	);
}

/** The caller's voice: still stubs between calls, moving while one is on. */
function Voice() {
	const frame = useCurrentFrame();
	const { card, wave } = LAYOUT[useFormat()];

	return (
		<div
			style={{
				position: "absolute",
				left: 0,
				right: 0,
				top: wave.y - card.y - wave.height / 2,
				display: "flex",
				justifyContent: "center",
			}}
		>
			<Wave
				seed="screening-call"
				bars={9}
				width={8}
				gap={8}
				height={wave.height}
				color={color("ink")}
				level={loudness(frame)}
			/>
		</div>
	);
}

/** 1 while a call is on, 0 otherwise. */
function loudness(frame: number): number {
	if (live(frame)) return 1;
	return 0;
}

/** The call's clock, running from 00:00 to 15:00 over each call; faint at 00:00 between calls. */
function Clock() {
	const frame = useCurrentFrame();
	const { card, clock: place } = LAYOUT[useFormat()];
	const call = live(frame);
	const seconds = call ? elapsed({ call, frame }) * MINUTES * 60 : 0;
	const tone = call ? "ink" : "faint";

	return (
		<div
			style={{
				...text("heading-lg"),
				position: "absolute",
				left: 0,
				right: 0,
				bottom: card.y + card.height - place.bottom,
				textAlign: "center",
				direction: "ltr",
				fontVariantNumeric: "tabular-nums",
				color: color(tone),
			}}
		>
			{clock(seconds)}
		</div>
	);
}

/**
 * Seconds as a call clock, minutes and seconds with two digits each.
 * Example: 0 is "00:00", 450 is "07:30", 900 is "15:00".
 */
function clock(seconds: number): string {
	const minutes = Math.floor(seconds / 60);
	const rest = Math.floor(seconds % 60);
	return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}
