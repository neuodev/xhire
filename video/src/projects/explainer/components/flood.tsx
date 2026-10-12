import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/flood/beats";
import { Pile } from "@/projects/explainer/components/flood/pile";
import { Post } from "@/projects/explainer/components/flood/post";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";
import type { VersionProps } from "@/projects/explainer/format";

/**
 * "We needed a senior software engineer": Ahmed's LinkedIn post draws more than 300 applicants
 * and a pile of CVs, which the next scene opens into a sea.
 */
export function Flood({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade>
				<Pile />
				<Post />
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
