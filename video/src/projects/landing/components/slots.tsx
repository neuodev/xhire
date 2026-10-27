import { Recording } from "@/projects/landing/components/recording";
import { CUTS } from "@/projects/landing/timeline";

/** The booking calendar, its time slots and the footer, sped up so they pass quickly. */
export function Slots() {
	return (
		<Recording
			trimBefore={CUTS.slots.trimBefore}
			playbackRate={CUTS.slots.playbackRate}
		/>
	);
}
