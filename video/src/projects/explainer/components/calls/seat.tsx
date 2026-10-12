import { Easing, interpolate, useCurrentFrame } from "remotion";
import { Avatar } from "@/projects/explainer/components/avatar";
import {
	advance,
	type Call,
	calls,
	elapsed,
	GO,
	LEAVE,
} from "@/projects/explainer/components/calls/beats";
import { LAYOUT, standing } from "@/projects/explainer/components/calls/layout";
import { applicants, LINE } from "@/projects/explainer/components/line/layout";
import { clamp, glide, progress } from "@/projects/explainer/components/motion";
import { type Format, useFormat } from "@/projects/explainer/format";
import { color } from "@/shared/theme";

/** How far a person rises as they leave the card once their call is over. */
const RISE = 48;

/**
 * How the glide into the seat bends, as a reshaping of how far along it is (0 to 1) on each axis.
 *   landscape: straight across, the line and the seat share a centre line.
 *   portrait: the front of the line stands right of the card and under it, so they rise up its
 *     side first and then sweep left into the seat, never crossing the voice or the clock.
 * Example: halfway through the portrait glide, y has come 1 - 0.5^3 = 87.5% of the way up, x
 * only 0.5^3 = 12.5% of the way left: from x 852, y 1062 to x 813, y 675, the avatar's left
 * edge at 813 - 50 = 763, still clear of the card's right edge at 750.
 */
const straight = (t: number) => t;
/** How the glide into the seat bends on each axis, in each format. */
const BEND: Record<Format, { x: (t: number) => number; y: (t: number) => number }> = {
	landscape: { x: straight, y: straight },
	portrait: { x: Easing.in(Easing.cubic), y: Easing.out(Easing.cubic) },
};

/**
 * Whoever is in a call: each glides from the front of the line into the card's seat, sits
 * through the call while a ring fills around them, then rises out.
 */
export function Callers() {
	return (
		<>
			{calls.map((call) => (
				<Caller
					key={call.index}
					call={call}
				/>
			))}
		</>
	);
}

/** Whether someone is in the seat, or nearly: the dashed empty seat hides while they are. */
export function seated(frame: number): boolean {
	return calls.some((call) => frame >= call.seated - 2 && frame < call.out + LEAVE);
}

function Caller({ call }: { call: Call }) {
	const frame = useCurrentFrame();
	const format = useFormat();
	const { seat } = LAYOUT[format];
	const applicant = applicants.at(call.index);
	if (!applicant || frame < call.start) return null;

	// Where they stood in line the moment they were called: in landscape on the seat's own
	// centre line, so they glide straight across; in portrait at the front of the rows under the
	// card, so they glide up into it.
	const from = standing({
		format,
		position: call.index - advance({ frame: call.start, position: call.index }),
	});
	const moved = interpolate(frame, [call.start, call.start + GO], [0, 1], {
		...clamp,
		easing: glide,
	});
	const leave = progress({ frame, at: call.out, frames: LEAVE });
	const bend = BEND[format];
	const x = interpolate(bend.x(moved), [0, 1], [from.spot.x, seat.x]);
	const y = interpolate(bend.y(moved), [0, 1], [from.y, seat.y]);
	const size = interpolate(moved, [0, 1], [LINE.avatar, seat.avatar]);

	return (
		<div
			style={{
				position: "absolute",
				left: x - size / 2,
				top: y - size / 2 - leave * RISE,
				width: size,
				height: size,
				display: "flex",
				opacity: 1 - leave,
			}}
		>
			<Avatar
				size={size}
				shade={applicant.shade}
			/>
			<Progress
				size={size}
				done={elapsed({ call, frame })}
			/>
		</div>
	);
}

/** An ink ring around the caller, filling clockwise from the top as the call runs. */
function Progress({ size, done }: { size: number; done: number }) {
	if (done <= 0) return null;
	// 8 px outside the avatar, as the size of the avatar's own 48-unit box.
	const radius = 24 + (8 * 48) / size;

	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 48 48"
			overflow="visible"
			style={{ position: "absolute", inset: 0 }}
			aria-hidden
		>
			<circle
				cx="24"
				cy="24"
				r={radius}
				fill="none"
				stroke={color("ink")}
				strokeWidth={(3 * 48) / size}
				strokeLinecap="round"
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - done}
				transform="rotate(-90 24 24)"
			/>
		</svg>
	);
}
