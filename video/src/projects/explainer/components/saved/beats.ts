import { localized } from "@/projects/explainer/language";
import { scenesFor, word } from "@/projects/explainer/timeline";

/**
 * The frames the scene moves on, from its first frame. The scene opens in the pause before
 * "من غير" ("Without"), so the week has settled before anything moves, and ends in the pause
 * after "مناسب" ("fit"), so the clean week holds still for a moment (من 21, غير 21, يضيع 46,
 * وقته 60, مناسب 81). The English pause is shorter ("Without" at 9), so its lift waits for
 * "team" (18), once the week's 10-frame entrance is over.
 */
export const beat = localized((language) => ({
	/**
	 * "من غير" ("Without your team"): the red interviews lift off the team's week, one every
	 * `STEP` frames, so the viewer watches the week empty out: ten of them, the last leaving 27
	 * frames after the first.
	 */
	lift: word({ scene: "saved", said: { ar: "غير", en: "team" }, language }).from - 2,
	end: scenesFor(language).saved.duration,
}));

/** Frames between two interviews lifting off. */
export const STEP = 3;

/**
 * Frames after an interview starts lifting before the work under it slides back and its
 * strike lifts, so the work fills the space the interview leaves rather than meeting it.
 */
export const RETURN = 4;
