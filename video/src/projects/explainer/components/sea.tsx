import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp } from "@/projects/explainer/components/motion";
import { beats } from "@/projects/explainer/components/sea/beats";
import { Counter } from "@/projects/explainer/components/sea/counter";
import { Heap } from "@/projects/explainer/components/sea/heap";
import { Stage } from "@/projects/explainer/components/stage";
import type { VersionProps } from "@/projects/explainer/format";

/**
 * "بحر من CVs، وGitHub، وportfolios... وكله لازم يتراجع": the 300 applicants rise into a heap
 * that fills the frame; the camera dives into one of them as its CV, GitHub and portfolio are
 * named, then pulls back out to the whole heap, none of it reviewed yet.
 */
export function Sea({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade>
				<Heap />
				<Counter />
			</Fade>
		</Stage>
	);
}

/** The whole scene fading to the plain canvas over its last frames, into the next scene. */
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();

	return (
		<AbsoluteFill
			style={{
				opacity: interpolate(frame, [beats.end - 6, beats.end], [1, 0], clamp),
			}}
		>
			{children}
		</AbsoluteFill>
	);
}
