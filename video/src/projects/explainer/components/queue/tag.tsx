import { useCurrentFrame } from "remotion";
import { progress } from "@/projects/explainer/components/motion";
import { beat, CHOSEN, camera, place, QUEUE } from "@/projects/explainer/components/queue/layout";
import { arabic } from "@/projects/explainer/components/type";
import { color, radius, space } from "@/shared/theme";

// The two verdicts over the line: amber "على القد" over the one picked, then blue "أحسن واحد"
// over the best one, far back. The caption leaves "على القد" to its tag.
export function Tag() {
	return (
		<>
			<Verdict
				position={CHOSEN}
				at={beat.barely}
				lift={QUEUE.lift}
				tone={{ fill: "warning-soft", ink: "warning-deep" }}
				label="على القد"
			/>
			<Verdict
				position={QUEUE.best}
				at={beat.bestRing}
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

// A small tag above one applicant, rising in as their ring draws.
function Verdict({ position, at, lift, tone, label }: VerdictProps) {
	const frame = useCurrentFrame();
	if (frame < at) return null;
	const spot = place({ view: camera(frame), position });
	const shown = progress({ frame, at, frames: 10 });
	// The top of the avatar, clear of its ring.
	const top = QUEUE.y - spot.size * 0.65 - lift;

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
