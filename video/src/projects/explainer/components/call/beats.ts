import { localized } from "@/projects/explainer/language";
import { type Said, word } from "@/projects/explainer/timeline";

/**
 * The scene's beats, each landing just before the voice's word. With today's timings
 * (يستاهل 18, بيعمله 30, screening 42, call 59), pick is frame 16, slide 26, focus 30,
 * first 46, ask 54 and second 57. In English (deserves 15, gets 33, screening 47, their 69):
 * pick 13, slide 23, focus 33, first 51, ask 59 and second 67, so the second claim is still
 * checked after its question shows.
 */
export const beats = localized((language) => {
	// Where a word starts, in frames from the scene's first frame.
	const at = (said: Said) => word({ scene: "call", said, language }).from;
	const deserves = at({ ar: "يستاهل", en: "deserves" });
	const screening = at({ ar: "screening", en: "screening" });

	return {
		// The shortlist rows come in.
		enter: 0,
		// "يستاهل" ("deserves"): the deserving ones are ringed blue, the rest grey out.
		pick: deserves - 2,
		// The column glides from the centre to its side, making room for the call.
		slide: deserves + 8,
		// "بيعمله" ("gets"): the grey ones leave, the three close up and their calls start; the
		// big call and the CV open beside the one in the middle.
		focus: at({ ar: "بيعمله", en: "gets" }),
		// "screening": the first claim is checked and holds up.
		first: screening + 4,
		// Xhire's question about the second claim shows under its voice, once the first has
		// landed.
		ask: screening + 12,
		// "call" ("their experience"): the second claim is checked and does not hold up.
		second: at({ ar: "call", en: "their" }) - 2,
	};
});

/** Frames a dot takes to travel from the voice to the claim it checks. */
export const TRAVEL = 7;

/** Frames each scene fades to the plain canvas over at its end. */
export const FADE = 6;
