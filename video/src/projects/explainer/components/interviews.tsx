import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/interviews/beats";
import { Call } from "@/projects/explainer/components/interviews/call";
import { Hub } from "@/projects/explainer/components/interviews/hub";
import { clamp } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";
import type { VersionProps } from "@/projects/explainer/format";

/**
 * "وبعدها بيعمل live interview مع اللي عدى، بالعربي أو بالإنجليزي، ومش واحد ورا التاني،
 * كلهم في نفس الوقت": one video call with the Xhire interviewer shrinks into a small call,
 * which becomes one of dozens of live calls around the interviewer at once.
 */
export function Interviews({ format, theme, language }: VersionProps) {
	return (
		<Stage
			format={format}
			theme={theme}
			language={language}
		>
			<FadeOut>
				<Call />
				<Hub />
			</FadeOut>
		</Stage>
	);
}

/** The scene's last frames fade to the plain canvas, so the next scene starts clean. */
function FadeOut({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const opacity = interpolate(frame, [beats.end - 6, beats.end], [1, 0], clamp);
	return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}
