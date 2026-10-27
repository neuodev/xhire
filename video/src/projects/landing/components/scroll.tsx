import { Recording } from "@/projects/landing/components/recording";
import { CUTS } from "@/projects/landing/timeline";

/** The page from the hero to the booking heading, as recorded. */
export function Scroll() {
	return (
		<Recording
			trimBefore={CUTS.scroll.trimBefore}
			playbackRate={CUTS.scroll.playbackRate}
		/>
	);
}
