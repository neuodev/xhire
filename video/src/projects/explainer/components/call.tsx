import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { FADE } from "@/projects/explainer/components/call/beats";
import { Dots } from "@/projects/explainer/components/call/dot";
import { Interviewer } from "@/projects/explainer/components/call/interviewer";
import { Resume } from "@/projects/explainer/components/call/resume";
import { Shortlist } from "@/projects/explainer/components/call/shortlist";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";
import type { VersionProps } from "@/projects/explainer/format";
import { scenes } from "@/projects/explainer/timeline";

/**
 * "واللي يستاهل، بيعمله screening call عن خبرته": the profiles the screening made line up; on
 * "يستاهل" only the deserving ones are ringed blue and the rest grey out. Each of the three
 * starts a small call with Xhire, and the middle one's call opens beside his CV: Xhire asks
 * about each claim, the first holds up and the second turns out inflated.
 */
export function Call({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade>
				<Shortlist />
				<Interviewer />
				<Resume />
				<Dots />
			</Fade>
		</Stage>
	);
}

/** The whole scene, fading out over its last frames so it hands over to a plain canvas. */
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const end = scenes.call.duration;
	const opacity = interpolate(frame, [end - FADE, end], [1, 0], clamp);

	return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}
