import { interpolate, useCurrentFrame } from "remotion";
import { clamp } from "@/projects/explainer/components/motion";
import { arrival, entry } from "@/projects/explainer/components/screening/beats";
import { CV, useLayout } from "@/projects/explainer/components/screening/layout";
import { PEOPLE } from "@/projects/explainer/components/screening/people";
import { LucideFileText } from "@/shared/icons";
import { border, color, radius, space } from "@/shared/theme";

/** CVs entering from the right at a steady pace, one after another, into the lens. */
export function Stream() {
	return PEOPLE.map((person, order) => (
		<Cv
			key={person.name}
			order={order}
		/>
	));
}

/** One CV card sliding left at constant speed until the lens covers it. */
function Cv({ order }: { order: number }) {
	const frame = useCurrentFrame();
	const { cv, lens } = useLayout();
	const start = entry(order);
	const end = arrival(order);
	if (frame < start || frame > end) return null;

	const x = interpolate(frame, [start, end], [cv.enter, lens.x], clamp);

	return (
		<div
			style={{
				position: "absolute",
				left: x - CV.width / 2,
				top: lens.y - CV.height / 2,
				width: CV.width,
				height: CV.height,
				boxSizing: "border-box",
				background: color("canvas-elevated"),
				border: border(),
				borderRadius: radius("sm"),
				display: "flex",
				flexDirection: "column",
				alignItems: "center",
				justifyContent: "center",
				gap: space("xxs"),
				opacity: entrance({ frame, start, fade: cv.fade }),
			}}
		>
			<LucideFileText
				size={CV.icon}
				color={color("mute")}
			/>
			<Bar width={48} />
			<Bar width={32} />
		</div>
	);
}

/**
 * How much of a CV shows as it enters: whole when it slides in from off the frame (landscape);
 * in portrait it starts inside the safe zone, so it fades in over its first `fade` frames.
 */
function entrance({ frame, start, fade }: { frame: number; start: number; fade: number | null }) {
	if (fade === null) return 1;
	return interpolate(frame, [start, start + fade], [0, 1], clamp);
}

/** A grey line of text on a CV. */
function Bar({ width }: { width: number }) {
	return (
		<div
			style={{
				width,
				height: 6,
				borderRadius: 3,
				background: color("hairline"),
			}}
		/>
	);
}
