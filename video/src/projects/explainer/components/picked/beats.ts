import { scenes, word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "picked", text });
}

// When things happen, in frames from the scene's first frame, each on Ahmed's word.
export const beats = {
	// The whole line fades in at once from the cut, already standing still.
	enter: 0,
	// "وفي الآخر؟": thin ink rings sweep over the few at the front the team met, front first.
	seen: at("وفي").from - 2,
	// "اخترنا أوّل حد ينفع": the last of them steps up out of the line and the camera closes in.
	chose: at("اخترنا").from - 2,
	// "ينفع": their ring turns amber, under 3 s in.
	will: at("ينفع").from - 2,
	// "على القد": the amber tag over them says it.
	barely: at("على").from - 2,
	// "وأحسن واحد؟": the long glide back along the line to the best one.
	best: at("وأحسن").from - 3,
	// Their blue ring draws as the glide settles, by the end of "واحد", and holds through
	// "يمكن محدش كلّمه أصلًا".
	bestRing: at("واحد").to - 6,
	end: scenes.picked.duration,
};

// How many at the front of the line the team met before giving up, and the frames between
// their rings as the sweep runs back. No number is shown: the rings alone say "only these few".
// Example: the fourth (position 3) is ringed from `beats.seen + 3 * 2`.
export const SEEN = 12;
export const RING_STEP = 2;

// The one picked: the last one met, the first who would do once they stopped looking.
export const PICKED = SEEN - 1;

// The best applicant, among the last to apply: only three stand behind them, so the line's
// end shows in the shot.
export const BEST = 296;

// How far the one picked steps up out of the line.
export const LIFT = 32;
