import { interpolate, useCurrentFrame } from "remotion";
import { clamp, ease, progress } from "@/projects/explainer/components/motion";
import {
	beat,
	CHOSEN,
	camera,
	FRAME_WIDTH,
	INTERVIEWS,
	place,
	QUEUE,
} from "@/projects/explainer/components/queue/layout";
import { arabic, numeral } from "@/projects/explainer/components/type";
import { color, space } from "@/shared/theme";

// Space between the avatars' bottom and the bracket, and the height of its end ticks.
const GAP = 16;
const TICK = 10;
const LABEL_WIDTH = 200;
const SHARE_WIDTH = 600;
// heading-lg's line height, so the share line starts right under the count.
const COUNT_LINE = 80;
const CONTENT = { left: 120, right: 1800 };

// Once the month is up, a bracket under the 28 the team reached, drawn from the front, with
// "28" beneath it. It rides with the queue.
export function Bracket() {
	const frame = useCurrentFrame();
	const at = beat.lastInterview + 3;
	if (frame < at) return null;
	const view = camera(frame);
	const first = place({ view, position: 0 });
	const last = place({ view, position: CHOSEN });
	const start = first.x + first.size / 2;
	const end = last.x - last.size / 2;
	const y = QUEUE.y + first.size / 2 + GAP;
	const drawn = interpolate(frame, [at, at + 14], [0, 1], { ...clamp, easing: ease });

	return (
		<>
			<svg
				width={FRAME_WIDTH}
				height={y + 2}
				style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}
				aria-hidden
			>
				<path
					d={`M ${start} ${y - TICK} V ${y} H ${end} V ${y - TICK}`}
					fill="none"
					stroke={color("body")}
					strokeWidth={2}
					strokeLinecap="round"
					strokeLinejoin="round"
					pathLength={1}
					strokeDasharray={1}
					strokeDashoffset={1 - drawn}
				/>
			</svg>
			<Count
				x={labelX({ start, end })}
				y={y + space("xs")}
				at={at + 8}
			/>
			<Share
				x={labelX({ start, end })}
				y={y + space("xs") + COUNT_LINE}
				at={at + 14}
			/>
		</>
	);
}

// What the 28 are out of 300, said quietly under the count.
function Share({ x, y, at }: { x: number; y: number; at: number }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at, frames: 10 });

	return (
		<div
			style={{
				...arabic("body-lg"),
				position: "absolute",
				left: x - SHARE_WIDTH / 2,
				top: y,
				width: SHARE_WIDTH,
				textAlign: "center",
				color: color("body"),
				opacity: shown,
				translate: `0 ${(1 - shown) * -8}px`,
			}}
		>
			{`أقل من ${numeral(10)}% من ${numeral(QUEUE.total)}`}
		</div>
	);
}

// The middle of the bracket's part inside the content area, so "28" stays in view while the
// camera closes in on the one picked, and leaves with the bracket on the glide back.
function labelX({ start, end }: { start: number; end: number }): number {
	const left = Math.max(end, CONTENT.left);
	const right = Math.min(start, CONTENT.right);
	return (left + right) / 2;
}

// "28", centred under the bracket.
function Count({ x, y, at }: { x: number; y: number; at: number }) {
	const frame = useCurrentFrame();
	const shown = progress({ frame, at, frames: 10 });

	return (
		<div
			style={{
				...arabic("heading-lg"),
				position: "absolute",
				left: x - LABEL_WIDTH / 2,
				top: y,
				width: LABEL_WIDTH,
				textAlign: "center",
				color: color("ink"),
				opacity: shown,
				translate: `0 ${(1 - shown) * -8}px`,
			}}
		>
			{numeral(INTERVIEWS)}
		</div>
	);
}
