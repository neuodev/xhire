import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { beats } from "@/projects/explainer/components/flood/beats";
import { Headline } from "@/projects/explainer/components/flood/headline";
import { Pile } from "@/projects/explainer/components/flood/pile";
import { Post } from "@/projects/explainer/components/flood/post";
import { Tally } from "@/projects/explainer/components/flood/tally";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { Stage } from "@/projects/explainer/components/stage";

// "We needed a senior software engineer": Ahmed's LinkedIn post draws 300 applicants and a
// pile of CVs. On "the problem wasn't the number" only "+٣٠٠" stays, then it gives way to
// "the problem was in the math".
export function Flood() {
	return (
		<Stage>
			<Fade>
				<Backdrop />
				<Tally />
				<Headline />
			</Fade>
		</Stage>
	);
}

// Frames the post and its pile take to clear away.
const CLEAR = 14;

// The post with its pile, clearing away when Ahmed says the count was not the problem, so the
// number stands alone on the canvas.
function Backdrop() {
	const frame = useCurrentFrame();
	const steps = [beats.back, beats.back + CLEAR];

	return (
		<AbsoluteFill
			style={{
				scale: interpolate(frame, steps, [1, 0.96], { ...clamp, easing: glide }),
				opacity: interpolate(frame, steps, [1, 0], { ...clamp, easing: glide }),
			}}
		>
			<Pile />
			<Post />
		</AbsoluteFill>
	);
}

// The whole scene fading to the plain canvas over its last frames, into the next scene.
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
