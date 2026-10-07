import { interpolate, useCurrentFrame } from "remotion";
import { FLIGHT, flyAt } from "@/projects/explainer/components/calendar/beats";
import { cell, panel, type Week, weeks } from "@/projects/explainer/components/calendar/layout";
import { clamp, progress } from "@/projects/explainer/components/motion";
import { border, color, radius } from "@/shared/theme";

// The seven week panels, first week on the right, each a grid of empty slots.
export function Weeks() {
	return (
		<>
			{weeks.map((week) => (
				<Panel
					key={week.id}
					week={week}
				/>
			))}
		</>
	);
}

// One week: it slides in with the cut and fades as its interviews leave for the slot.
function Panel({ week }: { week: Week }) {
	const frame = useCurrentFrame();
	const enter = progress({ frame, at: week.week, frames: 8 });
	const leave = interpolate(
		frame,
		[flyAt(week.first), flyAt(week.last) + FLIGHT / 2],
		[1, 0],
		clamp,
	);
	const opacity = enter * leave;
	if (opacity <= 0) return null;

	return (
		<div
			style={{
				position: "absolute",
				left: week.left,
				top: panel.top,
				width: panel.width,
				height: panel.height,
				boxSizing: "border-box",
				background: color("canvas-elevated"),
				border,
				borderRadius: radius("md"),
				opacity,
				translate: `0 ${interpolate(enter, [0, 1], [12, 0])}px`,
			}}
		>
			{week.cells.map((slot) => (
				<Empty
					key={slot.id}
					x={slot.x}
					y={slot.y}
				/>
			))}
		</div>
	);
}

// A free slot. Its position is measured from the panel's outer edge, so it drops the border.
function Empty({ x, y }: { x: number; y: number }) {
	return (
		<div
			style={{
				position: "absolute",
				left: x - 2,
				top: y - 2,
				width: cell.width,
				height: cell.height,
				borderRadius: radius("sm") / 2,
				background: color("hairline-soft"),
			}}
		/>
	);
}
