import { interpolate, useCurrentFrame } from "remotion";
import { clamp, ease } from "@/projects/explainer/components/motion";
import { BEST, beats, PICKED } from "@/projects/explainer/components/picked/beats";
import { FLIGHT } from "@/projects/explainer/components/picked/camera";
import { located } from "@/projects/explainer/components/picked/layout";
import { useFormat } from "@/projects/explainer/format";
import { color } from "@/shared/theme";

/**
 * A marker ring's size on screen, its stroke, and the avatar sizes it fades out between: it
 * shows in full while a person is drawn under 48 px, where their own ring is too thin to see,
 * and is gone by 96 px, where their own ring reads again.
 */
const MARK = { size: 44, stroke: 5, full: 48, gone: 96 };

/** Frames a marker ring takes to draw round. */
const DRAW = 8;

/**
 * Portrait only: while the camera pulls back to the whole line, the people shrink to 11 px and
 * their rings with them. A fixed-size ring keeps the two that matter findable: amber round the
 * one picked, near the front, and blue round the best one, drawing in at the end of the line
 * as the flight holds there, so the eye has its target before the camera goes in.
 */
export function Marks() {
	if (useFormat() === "landscape") return null;

	return (
		<>
			<Mark
				position={PICKED}
				tone="warning"
				at={beats.best}
			/>
			<Mark
				position={BEST}
				tone="link"
				at={beats.best + FLIGHT.out}
			/>
		</>
	);
}

type MarkProps = { position: number; tone: string; at: number };

function Mark({ position, tone, at }: MarkProps) {
	const frame = useCurrentFrame();
	if (frame < at) return null;
	const where = located({ format: "portrait", frame, position });
	const small = interpolate(where.size, [MARK.full, MARK.gone], [1, 0], clamp);
	const drawn = interpolate(frame, [at, at + DRAW], [0, 1], { ...clamp, easing: ease });
	const opacity = small * where.shown;
	if (opacity <= 0) return null;
	const radius = (MARK.size - MARK.stroke) / 2;

	return (
		<svg
			width={MARK.size}
			height={MARK.size}
			style={{
				position: "absolute",
				left: where.x - MARK.size / 2,
				top: where.y - MARK.size / 2,
				opacity,
				overflow: "visible",
			}}
			aria-hidden
		>
			<circle
				cx={MARK.size / 2}
				cy={MARK.size / 2}
				r={radius}
				fill="none"
				stroke={color(tone)}
				strokeWidth={MARK.stroke}
				pathLength={1}
				strokeDasharray={1}
				strokeDashoffset={1 - drawn}
				transform={`rotate(-90 ${MARK.size / 2} ${MARK.size / 2})`}
			/>
		</svg>
	);
}
