import { localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/** The frames the scene moves on, each a few frames ahead of the word it lands on. */
export const beats = localized((language) => {
	const at = (said: Said) => word({ scene: "interviews", said, language });
	const english = at({ ar: "بالإنجليزي", en: "English" });

	return {
		/**
		 * "وبعدها live interview" ("Then a live interview"): the call is on from the cut; the
		 * interviewer asks its question while the voice names the interview.
		 */
		asks: at({ ar: "live", en: "live" }).from - 2,
		asked: at({ ar: "interview", en: "interview" }).to,
		/** "بالعربي" ("in Arabic"): the question's language shows. */
		arabic: at({ ar: "بالعربي", en: "Arabic" }).from - 2,
		/** "أو بالإنجليزي" ("or English"): the same call switches to English and asks again. */
		english: english.from - 2,
		answered: english.to + 8,
		/**
		 * "ومش واحد" ("And not one"): the call shrinks to the centre and becomes one small call
		 * (in by frame 134).
		 */
		shrink: at({ ar: "ومش", en: "And" }).from - 2,
		small: at({ ar: "واحد", en: "one" }).from + 2,
		/**
		 * "ورا التاني" ("after another"): it takes its place in a hub of calls popping in around
		 * it, so the hub is whole (about 16 frames later) before "كلهم في نفس الوقت" and holds on
		 * screen to the cut: from frame 135 to 198, rather than the last 35 frames.
		 */
		hub: at({ ar: "التاني", en: "another" }).from - 2,
		/** "كلهم" ("All of them"): every call is live, activity running out along the spokes. */
		full: at({ ar: "كلهم", en: "All" }).from,
		end: scenesFor(language).interviews.duration,
	};
});
