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

// The four people doing the interviews, at the front of the line. The chip rides with the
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

// The four people on the team, one after another.
const MEMBERS = [0, 1, 2, 3];

// Frames between two teammates stepping in.
const STAGGER = 4;

// Four ink circles, one per teammate, stepping in on "4".
function Members() {
	return (
		<div style={{ display: "flex" }}>
			{MEMBERS.map((order) => (
				<Member
					key={order}
					order={order}
				/>
			))}
		</div>
	);
}

function Member({ order }: { order: number }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at: beat.team + order * STAGGER, frames: 8 });
	const overlap = order > 0;
	// Each circle tucks under the one before it, so four fit beside the queue's front.

	return (
		<div
			style={{
				boxSizing: "border-box",
				width: TEAM.member,
				height: TEAM.member,
				marginInlineStart: overlap ? -20 : 0,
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
