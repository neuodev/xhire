import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Call } from "@/projects/explainer/components/cheaters/call";
import { Candidate } from "@/projects/explainer/components/cheaters/candidate";
import { Code } from "@/projects/explainer/components/cheaters/code";
import { Repo } from "@/projects/explainer/components/cheaters/repo";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";

// "واللي قابلناهم؟ كتير منهم كان الـ AI بيجاوب عنهم": the perfect candidate's photo peels off
// with nobody behind it, then the task, the project and the interview are shown for what they
// were, one at a time, while the card keeps score on the right.
export function Cheaters() {
	return (
		<Stage>
			<Fade>
				<Candidate />
				<Code />
				<Repo />
				<Call />
			</Fade>
		</Stage>
	);
}

// Clears the scene to the plain canvas over its last frames.
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{ opacity: interpolate(frame, [beat.end - 6, beat.end], [1, 0], clamp) }}>
			{children}
		</AbsoluteFill>
	);
}
