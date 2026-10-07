import { interpolate, useCurrentFrame } from "remotion";
import { clamp, progress } from "@/projects/explainer/components/motion";
import {
	beat,
	camera,
	FRAME_WIDTH,
	place,
	QUEUE,
	TEAM,
} from "@/projects/explainer/components/queue/layout";
import { arabic } from "@/projects/explainer/components/type";
import { LucideUser } from "@/shared/icons";
import { border, color, radius, space } from "@/shared/theme";

// The two people doing the interviews, at the front of the line. The chip rides with the
// queue's front, so it leaves when the camera travels back.
export function Team() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beat.team - 2, frames: 10 });
	const front = place({ view: camera(frame), position: 0 });

	return (
		<div
			style={{
				position: "absolute",
				right: FRAME_WIDTH - TEAM.right,
				top: QUEUE.y,
				translate: `${front.x - QUEUE.front}px -50%`,
				boxSizing: "border-box",
				height: TEAM.member + 2 * space("xs"),
				paddingInline: space("xs"),
				paddingInlineEnd: space("sm"),
				background: color("canvas-elevated"),
				border,
				borderRadius: radius("pill"),
				display: "flex",
				alignItems: "center",
				gap: space("xs"),
				opacity: shown,
			}}
		>
			<Members />
			<Label />
		</div>
	);
}

// Two ink circles, one per teammate, stepping in on "اتنين".
function Members() {
	return (
		<div style={{ display: "flex" }}>
			<Member at={beat.team} />
			<Member
				at={beat.team + 5}
				overlap
			/>
		</div>
	);
}

function Member({ at, overlap = false }: { at: number; overlap?: boolean }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at, frames: 8 });

	return (
		<div
			style={{
				boxSizing: "border-box",
				width: TEAM.member,
				height: TEAM.member,
				marginInlineStart: overlap ? -12 : 0,
				borderRadius: "50%",
				border: `2px solid ${color("canvas-elevated")}`,
				background: color("ink"),
				display: "flex",
				alignItems: "center",
				justifyContent: "center",
				opacity: interpolate(shown, [0, 0.4], [0, 1], clamp),
				scale: interpolate(shown, [0, 1], [0.6, 1], clamp),
			}}
		>
			<LucideUser
				size={28}
				color={color("canvas-elevated")}
			/>
		</div>
	);
}

// "الفريق", on the word.
function Label() {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beat.teamLabel, frames: 8 });

	return <span style={{ ...arabic("body-md"), color: color("ink"), opacity: shown }}>الفريق</span>;
}
