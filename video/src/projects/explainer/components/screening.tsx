import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp } from "@/projects/explainer/components/motion";
import { Counter } from "@/projects/explainer/components/screening/counter";
import { Lens } from "@/projects/explainer/components/screening/lens";
import { Profiles } from "@/projects/explainer/components/screening/profiles";
import { Connectors, Sources } from "@/projects/explainer/components/screening/sources";
import { Stream } from "@/projects/explainer/components/screening/stream";
import { Stage } from "@/projects/explainer/components/stage";
import { scenes } from "@/projects/explainer/timeline";

// Frames the scene takes to fade to the plain canvas at its end.
const FADE = 6;

// "فبنينا Xhire": the turning point. CVs stream in from the right, pass under the Xhire lens fed
// by GitHub, LinkedIn and the portfolio, and come out on the left as tidy profiles while the
// count under the lens reaches all ٣٠٠.
export function Screening() {
	return (
		<Stage>
			<Fade>
				<Stream />
				<Profiles />
				<Connectors />
				<Lens />
				<Sources />
				<Counter />
			</Fade>
		</Stage>
	);
}

// The whole scene, fading out over its last frames so it hands over to a plain canvas.
function Fade({ children }: { children: ReactNode }) {
	const frame = useCurrentFrame();
	const end = scenes.screening.duration;
	const opacity = interpolate(frame, [end - FADE, end], [1, 0], clamp);

	return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}
