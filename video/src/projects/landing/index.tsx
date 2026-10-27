import { Series } from "remotion";
import { Invite } from "@/projects/landing/components/invite";
import { Scroll } from "@/projects/landing/components/scroll";
import { Slots } from "@/projects/landing/components/slots";
import { CUTS, FADE } from "@/projects/landing/timeline";

/**
 * The film: a scroll through the landing page in Arabic, from the promise to the invite-only
 * waitlist, for LinkedIn's feed. Its scenes and timing are in timeline.ts. It has no sound yet.
 */
export function Landing() {
	return <Scenes />;
}

/** The three scenes in order, the invite fading in over the slots' last frames. */
function Scenes() {
	return (
		<Series>
			<Series.Sequence
				durationInFrames={CUTS.scroll.duration}
				name="Scroll"
			>
				<Scroll />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={CUTS.slots.duration}
				name="Slots"
			>
				<Slots />
			</Series.Sequence>
			<Series.Sequence
				durationInFrames={CUTS.invite.duration}
				offset={-FADE}
				name="Invite"
			>
				<Invite />
			</Series.Sequence>
		</Series>
	);
}
