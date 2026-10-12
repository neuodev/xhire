import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Call } from "@/projects/explainer/components/cheaters/call";
import { Code } from "@/projects/explainer/components/cheaters/code";
import { beat } from "@/projects/explainer/components/cheaters/timing";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";
import type { VersionProps } from "@/projects/explainer/format";

/**
 * "والـ technical task؟ راجع محلول بالـ AI. وفي الـ interview؟ الـ AI بيجاوب، وهو بيقرا": the
 * candidate's task comes back written by AI, then the interview shows the hidden screen the
 * answers are read from, one at a time.
 */
export function Cheaters({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<Fade>
				<Code />
				<Call />
			</Fade>
		</Stage>
	);
}

/** Clears the scene to the plain canvas over its last frames. */
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	return (
		<AbsoluteFill style={{ opacity: interpolate(frame, [beat.end - 6, beat.end], [1, 0], clamp) }}>
			{children}
		</AbsoluteFill>
	);
}
