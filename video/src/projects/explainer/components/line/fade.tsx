import type { ReactNode } from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { clamp } from "@/projects/explainer/components/motion";

/** Frames a scene takes to fade to the plain canvas at its end. */
export const FADE_OUT = 6;

/** The whole scene fading to the plain canvas over its last frames, so the cut is clean. */
export function Fade({ end, children }: { end: number; children: ReactNode }) {
	const frame = useCurrentFrame();
	const opacity = interpolate(frame, [end - FADE_OUT, end], [1, 0], clamp);

	return <AbsoluteFill style={{ opacity }}>{children}</AbsoluteFill>;
}
