import { useCurrentFrame } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import {
	beat,
	dim,
	HOURS,
	HOURS_EACH,
	INTERVIEWS,
	interviewAt,
	ROW,
} from "@/projects/explainer/components/queue/layout";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { border, color, radius } from "@/shared/theme";

const indices = Array.from({ length: INTERVIEWS }, (_, index) => index);

// The team's hours, two for every interview held so far: the total that closes the month's
// row on the left, at the weeks' height.
export function Stats() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beat.enter + 4, frames: 12 });
	const held = indices.filter((index) => frame >= interviewAt(index)).length;

	return (
		<div
			style={{
				position: "absolute",
				left: HOURS.x,
				top: ROW.top,
				width: HOURS.width,
				height: ROW.height,
				boxSizing: "border-box",
				background: color("canvas-elevated"),
				border,
				borderRadius: radius("md"),
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				opacity: shown * dim(frame),
				translate: `0 ${(1 - shown) * 16}px`,
			}}
		>
			<span style={{ ...arabic("heading-lg"), color: color("ink") }}>
				{`${numeral(held * HOURS_EACH)} ساعة`}
			</span>
			<span style={{ ...arabic("body-sm"), color: color("mute") }}>وقت الفريق</span>
		</div>
	);
}
