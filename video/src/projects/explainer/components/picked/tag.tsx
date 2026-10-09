import { useCurrentFrame } from "remotion";
import { LINE, place } from "@/projects/explainer/components/line/layout";
import { progress } from "@/projects/explainer/components/motion";
import { BEST, beats, LIFT, PICKED } from "@/projects/explainer/components/picked/beats";
import { camera } from "@/projects/explainer/components/picked/camera";
import { color, radius, space } from "@/shared/theme";
import { arabic } from "@/shared/type";

// The two verdicts over the line: amber "على القد" over the one picked, then blue "أحسن واحد"
// over the best one, far back.
export function Tags() {
	return (
		<>
			<Verdict
				position={PICKED}
				at={beats.barely}
				lift={LIFT}
				tone={{ fill: "warning-soft", ink: "warning-deep" }}
				label="على القد"
			/>
			<Verdict
				position={BEST}
				at={beats.bestRing}
				lift={0}
				tone={{ fill: "link-soft", ink: "link-deep" }}
				label="أحسن واحد"
			/>
		</>
	);
}

type VerdictProps = {
	position: number;
	at: number;
	lift: number;
	tone: { fill: string; ink: string };
	label: string;
};

// A small tag above one applicant, rising in on its word and riding with the camera.
function Verdict({ position, at, lift, tone, label }: VerdictProps) {
	const frame = useCurrentFrame();
	if (frame < at) return null;
	const spot = place({ view: camera(frame), position });
	const shown = progress({ frame, at, frames: 10 });
	// The top of the avatar, clear of its ring.
	const top = LINE.y - spot.size * 0.65 - lift;

	return (
		<div
			style={{
				...arabic("heading-md"),
				position: "absolute",
				left: spot.x,
				top: top - space("xs"),
				translate: `-50% calc(-100% + ${(1 - shown) * 8}px)`,
				padding: `${space("xs")}px ${space("sm")}px`,
				background: color(tone.fill),
				color: color(tone.ink),
				borderRadius: radius("sm"),
				whiteSpace: "nowrap",
				opacity: shown,
			}}
		>
			{label}
		</div>
	);
}
