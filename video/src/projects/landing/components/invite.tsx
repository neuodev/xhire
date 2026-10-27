import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { Recording } from "@/projects/landing/components/recording";
import { CUTS, FADE } from "@/projects/landing/timeline";

/**
 * The invite-only page with its waitlist form, the film's last word. It fades in over its
 * first 12 frames, so the recording's jump from the footer to it reads as a transition.
 *   frame 0 → opacity 0, frame 6 → 0.5, frame 12 → 1
 */
export function Invite() {
	const frame = useCurrentFrame();
	const opacity = interpolate(frame, [0, FADE], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});

	return (
		<AbsoluteFill style={{ opacity }}>
			<Recording
				trimBefore={CUTS.invite.trimBefore}
				playbackRate={CUTS.invite.playbackRate}
			/>
		</AbsoluteFill>
	);
}
