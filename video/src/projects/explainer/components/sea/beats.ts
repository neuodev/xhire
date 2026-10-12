import { localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/**
 * The scene's beats, each a few frames ahead of the word it lands on. The line opens on "CVs"
 * after a short silence ("A sea of CVs" in English, the heap rising through "A sea of").
 */
export const beats = localized((language) => {
	// Where a word starts, in frames from the scene's first frame.
	const at = (said: Said) => word({ scene: "sea", said, language }).from;
	const cvs = at({ ar: "CVs", en: "CVs" });
	// "وكله لازم يتراجع", "And every one had to be reviewed".
	const all = at({ ar: "وكله", en: "And" });

	return {
		// "CVs": the heap pours in from the bottom of the frame, row by row, from the scene's first
		// frame, and is full as the word ends.
		rise: { from: 0, to: cvs + 9 },
		// Then the camera dives into one applicant of the heap, in by "GitHub".
		dive: { from: cvs + 6, to: cvs + 29 },
		// Each part of that applicant comes alive on its word: the CV's pages as the camera
		// arrives, still on "CVs".
		pages: cvs + 16,
		github: at({ ar: "وGitHub", en: "GitHub" }) - 2,
		portfolios: at({ ar: "وportfolios", en: "portfolios" }) - 2,
		// "وكله لازم يتراجع": the camera pulls back out to the whole heap, and the count of those
		// reviewed lifts over it.
		back: { from: all - 8, to: all + 18 },
		count: all + 4,
		end: scenesFor(language).sea.duration,
	};
});
