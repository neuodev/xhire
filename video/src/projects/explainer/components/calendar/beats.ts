import { INTERVIEWS } from "@/projects/explainer/components/calendar/layout";
import { scenes, word } from "@/projects/explainer/timeline";

const scene = "calendar";
const seven = word({ scene, text: "سبع" });
const became = word({ scene, text: "بقى" });
const one = word({ scene, text: "واحد" });

// Frames each block takes to pop in, and to glide into the slot.
export const FILL = 6;
export const FLIGHT = 8;

// The scene's beats, in local frames, set by Ahmed's words.
export const beats = {
	// The weeks fill while he says "اللي كان هياخد مننا", done just before "سبع".
	fillFrom: 2,
	fillTo: seven.from - 3,
	// "سبع": the label and its bracket.
	label: seven.from - 2,
	// "بقى": the blocks start gathering.
	gather: became.from - 3,
	// "واحد": the last block has landed in the one slot.
	land: one.from,
	// The last frames fade to the plain canvas.
	fade: scenes.calendar.duration - 6,
	end: scenes.calendar.duration,
};

// When a block pops into its week, by its fill order.
export function fillAt(order: number): number {
	const step = (beats.fillTo - FILL - beats.fillFrom) / (INTERVIEWS - 1);
	return beats.fillFrom + order * step;
}

// When a block leaves for the slot, staggered so the last one lands on "واحد".
export function flyAt(order: number): number {
	const step = (beats.land - FLIGHT - beats.gather) / (INTERVIEWS - 1);
	return beats.gather + order * step;
}
