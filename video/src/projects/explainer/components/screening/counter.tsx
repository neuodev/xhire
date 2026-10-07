import { interpolate, useCurrentFrame } from "remotion";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/screening/beats";
import { COUNTER, LENS } from "@/projects/explainer/components/screening/layout";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { LucideCheck } from "@/shared/icons";
import { color, space } from "@/shared/theme";

// Under the lens, the applicants read so far counting up to all ٣٠٠, with a blue check once
// every one is done.
export function Counter() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beats.stream, frames: 10 });
	if (shown <= 0) return null;

	const read = Math.floor(interpolate(frame, [beats.count, beats.done], [0, COUNTER.total], clamp));

	return (
		<div
			style={{
				position: "absolute",
				left: LENS.x - COUNTER.width / 2,
				top: COUNTER.top,
				width: COUNTER.width,
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				gap: space("xxs"),
				opacity: shown,
			}}
		>
			<Count
				read={read}
				frame={frame}
			/>
			<div style={{ ...arabic("body-lg"), color: color("mute") }}>متقدم</div>
		</div>
	);
}

// "٣٠٠ من ٣٠٠": the running count in ink, the total in grey, the check beside it on the left.
function Count({ read, frame }: { read: number; frame: number }) {
	return (
		<div
			style={{
				...arabic("display-xl"),
				position: "relative",
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
			}}
		>
			<Running read={read} />
			<span style={{ color: color("mute") }}>من</span>
			<span style={{ color: color("mute") }}>{numeral(COUNTER.total)}</span>
			<Check frame={frame} />
		</div>
	);
}

// The count in a box as wide as the total, so the line never shifts as digits are added.
function Running({ read }: { read: number }) {
	return (
		<span style={{ display: "grid", color: color("ink") }}>
			<span style={{ gridArea: "1 / 1", visibility: "hidden" }}>{numeral(COUNTER.total)}</span>
			<span style={{ gridArea: "1 / 1", justifySelf: "end" }}>{numeral(read)}</span>
		</span>
	);
}

// A small blue check that draws itself once all ٣٠٠ are read.
function Check({ frame }: { frame: number }) {
	const shown = progress({ frame, at: beats.done, frames: 10 });
	if (shown <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				right: "100%",
				top: "50%",
				marginRight: space("sm"),
				width: COUNTER.check,
				height: COUNTER.check,
				translate: `0 -${COUNTER.check / 2}px`,
				borderRadius: "50%",
				background: `${color("link")}14`,
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				opacity: shown,
				scale: 0.9 + 0.1 * shown,
			}}
		>
			<LucideCheck
				size={COUNTER.check * 0.6}
				color={color("link")}
				draw={shown}
			/>
		</div>
	);
}
