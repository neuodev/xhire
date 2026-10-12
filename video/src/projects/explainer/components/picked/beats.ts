import { localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/**
 * When things happen, in frames from the scene's first frame, each on the voice's word. English
 * says "And" and "one" twice here; `nth` picks the one meant.
 */
export const beats = localized((language) => {
	const at = (said: Said, nth = 1) => word({ scene: "picked", said, language, nth });
	const second = language === "ar" ? 1 : 2;

	return {
		// The whole line fades in at once from the cut, already standing still.
		enter: 0,
		// "وفي الآخر؟" ("And in the end?"): thin ink rings sweep over the few at the front the
		// team met, front first.
		seen: at({ ar: "وفي", en: "And" }).from - 2,
		// "اخترنا أوّل حد ينفع" ("we hired the first one"): the last of them steps up out of the
		// line and the camera closes in.
		chose: at({ ar: "اخترنا", en: "we" }).from - 2,
		// "ينفع" ("good enough"): their ring turns amber, under 3 s in.
		will: at({ ar: "ينفع", en: "good" }).from - 2,
		// "على القد" ("Barely"): the amber tag over them says it.
		barely: at({ ar: "على", en: "Barely" }).from - 2,
		// "وأحسن واحد؟" ("And the best one?"): the long glide back along the line to the best one.
		best: at({ ar: "وأحسن", en: "And" }, second).from - 3,
		// Their blue ring draws as the glide settles, by the end of "واحد" ("one"), and holds
		// through "يمكن محدش كلّمه أصلًا".
		bestRing: at({ ar: "واحد", en: "one" }, second).to - 6,
		end: scenesFor(language).picked.duration,
	};
});

/**
 * How many at the front of the line the team met before giving up, and the frames between
 * their rings as the sweep runs back. No number is shown: the rings alone say "only these few".
 * Example: the fourth (position 3) is ringed from `beats.seen + 3 * 2`.
 */
export const SEEN = 12;
export const RING_STEP = 2;

/** The one picked: the last one met, the first who would do once they stopped looking. */
export const PICKED = SEEN - 1;

/**
 * The best applicant, among the last to apply: only three stand behind them, so the line's
 * end shows in the shot.
 */
export const BEST = 296;

/** How far the one picked steps up out of the line. */
export const LIFT = 32;
