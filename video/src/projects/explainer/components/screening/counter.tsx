import { interpolate, useCurrentFrame } from "remotion";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { beats, room } from "@/projects/explainer/components/screening/beats";
import { COUNTER, useLayout } from "@/projects/explainer/components/screening/layout";
import { pick, prose } from "@/projects/explainer/language";
import { LucideCheck } from "@/shared/icons";
import { color, space } from "@/shared/theme";
import { numeral } from "@/shared/type";

/**
 * Under the lens, the applicants read so far counting up to all 300, with a blue check once
 * every one is done.
 */
export function Counter() {
	const frame = useCurrentFrame();
	const { lens, counter } = useLayout();
	const shown = progress({ frame, at: beats.stream, frames: 10 });
	if (shown <= 0) return null;

	const read = Math.floor(interpolate(frame, [beats.count, beats.done], [0, COUNTER.total], clamp));
	// In portrait the count sits under the profile rows, stepping down as each comes in.
	const top = counter.top + room(frame) * counter.step;

	return (
		<div
			style={{
				position: "absolute",
				left: lens.x - counter.width / 2,
				top,
				width: counter.width,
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
			<div style={{ ...prose("body-lg"), color: color("mute") }}>
				{pick({ ar: "متقدم", en: "applicants" })}
			</div>
		</div>
	);
}

/**
 * "300 من 300", "300 of 300": the running count in ink, the total in grey, the check beside it
 * where the line ends (its left in Arabic, its right in English).
 */
function Count({ read, frame }: { read: number; frame: number }) {
	return (
		<div
			style={{
				...prose("display-xl"),
				position: "relative",
				display: "flex",
				alignItems: "center",
				gap: space("sm"),
			}}
		>
			<Running read={read} />
			<span style={{ color: color("mute") }}>{pick({ ar: "من", en: "of" })}</span>
			<span style={{ color: color("mute") }}>{numeral(COUNTER.total)}</span>
			<Check frame={frame} />
		</div>
	);
}

/** The count in a box as wide as the total, so the line never shifts as digits are added. */
function Running({ read }: { read: number }) {
	return (
		<span style={{ display: "grid", color: color("ink") }}>
			<span style={{ gridArea: "1 / 1", visibility: "hidden" }}>{numeral(COUNTER.total)}</span>
			<span style={{ gridArea: "1 / 1", justifySelf: "end" }}>{numeral(read)}</span>
		</span>
	);
}

/** A small blue check that draws itself once all 300 are read. */
function Check({ frame }: { frame: number }) {
	const shown = progress({ frame, at: beats.done, frames: 10 });
	if (shown <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				...pick({
					ar: { right: "100%", marginRight: space("sm") },
					en: { left: "100%", marginLeft: space("sm") },
				}),
				top: "50%",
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
