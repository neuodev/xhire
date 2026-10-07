import { interpolate, useCurrentFrame } from "remotion";
import { clamp, progress } from "@/projects/explainer/components/motion";
import {
	BLOCK,
	beat,
	dim,
	EYEBROW_TOP,
	interviewAt,
	PER_WEEK,
	ROW,
	STRIP,
	WEEK,
	WEEKS,
} from "@/projects/explainer/components/queue/layout";
import { arabic } from "@/projects/explainer/components/type";
import { LucideClock } from "@/shared/icons";
import { border, color, radius } from "@/shared/theme";

type Slot = { id: string; index: number };
type Week = { id: string; slots: Slot[] };

const weeks: Week[] = Array.from({ length: WEEKS }, (_, week) => ({
	id: `week-${week}`,
	slots: Array.from({ length: PER_WEEK }, (_, slot) => ({
		id: `week-${week}-slot-${slot}`,
		index: week * PER_WEEK + slot,
	})),
}));

// The team's calendar: "أكتر من شهر" over four weeks, right to left, each a line of 7
// interviews that fill as Ahmed counts them.
export function Strip() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beat.enter, frames: 14 });
	const style = { opacity: shown * dim(frame), translate: `0 ${(1 - shown) * 16}px` };

	return (
		<>
			<Eyebrow style={style} />
			<Weeks style={style} />
		</>
	);
}

type Entering = { opacity: number; translate: string };

// "أكتر من شهر", aligned to the row's right edge, where an Arabic reader starts.
function Eyebrow({ style }: { style: Entering }) {
	return (
		<div
			style={{
				...arabic("label-sm"),
				...style,
				position: "absolute",
				left: STRIP.x,
				top: EYEBROW_TOP,
				width: STRIP.width,
				textAlign: "start",
				color: color("mute"),
			}}
		>
			أكتر من شهر
		</div>
	);
}

function Weeks({ style }: { style: Entering }) {
	return (
		<div
			style={{
				...style,
				position: "absolute",
				left: STRIP.x,
				top: ROW.top,
				width: STRIP.width,
				display: "flex",
				gap: ROW.gap,
			}}
		>
			{weeks.map((week) => (
				<Panel
					key={week.id}
					week={week}
				/>
			))}
		</div>
	);
}

// One week: a hairline card holding one line of 7 slots, filled from the right.
function Panel({ week }: { week: Week }) {
	return (
		<div
			style={{
				boxSizing: "border-box",
				width: WEEK.width,
				height: ROW.height,
				background: color("canvas-elevated"),
				border,
				borderRadius: radius("md"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
			}}
		>
			<div
				style={{
					display: "grid",
					gridTemplateColumns: `repeat(${PER_WEEK}, ${BLOCK.width}px)`,
					gridAutoRows: BLOCK.height,
					gap: BLOCK.gap,
				}}
			>
				{week.slots.map((slot) => (
					<Block
						key={slot.id}
						slot={slot}
					/>
				))}
			</div>
		</div>
	);
}

// An empty slot, and the one-hour interview that fills it.
function Block({ slot }: { slot: Slot }) {
	return (
		<div
			style={{
				position: "relative",
				background: color("hairline-soft"),
				borderRadius: radius("sm"),
			}}
		>
			<Interview index={slot.index} />
		</div>
	);
}

function Interview({ index }: { index: number }) {
	const frame = useCurrentFrame();
	const at = interviewAt(index);
	if (frame < at) return null;
	const shown = progress({ frame, at, frames: 6 });

	return (
		<div
			style={{
				position: "absolute",
				inset: 0,
				background: color("ink"),
				borderRadius: radius("sm"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				opacity: interpolate(shown, [0, 0.4], [0, 1], clamp),
				scale: interpolate(shown, [0, 1], [0.7, 1], clamp),
			}}
		>
			<LucideClock
				size={20}
				color={color("canvas-elevated")}
			/>
		</div>
	);
}
