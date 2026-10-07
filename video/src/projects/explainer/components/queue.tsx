import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp } from "@/projects/explainer/components/motion";
import { Bracket } from "@/projects/explainer/components/queue/bracket";
import { beat, FADE_OUT } from "@/projects/explainer/components/queue/layout";
import { Line } from "@/projects/explainer/components/queue/line";
import { Stats } from "@/projects/explainer/components/queue/stats";
import { Strip } from "@/projects/explainer/components/queue/strip";
import { Tag } from "@/projects/explainer/components/queue/tag";
import { Team } from "@/projects/explainer/components/queue/team";
import { Stage } from "@/projects/explainer/components/stage";

// Hours lost reading every CV, then four people, 7 one-hour interviews a week: over a month
// they meet 28 of 300 and pick the last one, while the best one waits far back in the line,
// never called.
export function Queue() {
	return (
		<Stage>
			<Fade>
				<Stats />
				<Strip />
				<Line />
				<Team />
				<Bracket />
				<Tag />
			</Fade>
		</Stage>
	);
}

// Everything fades to the plain canvas over the scene's last frames.
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const opacity = interpolate(frame, [beat.end - FADE_OUT, beat.end], [1, 0], clamp);

	return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}
