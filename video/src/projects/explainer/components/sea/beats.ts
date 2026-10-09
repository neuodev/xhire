import { scenes, word } from "@/projects/explainer/timeline";

// Where a word starts, in frames from the scene's first frame.
function at(text: string): number {
	return word({ scene: "sea", text }).from;
}

// The scene's beats, each a few frames ahead of the word it lands on. The line opens on "CVs"
// after a short silence.
export const beats = {
	// "CVs": the heap pours in from the bottom of the frame, row by row, from the scene's first
	// frame, and is full as the word ends.
	rise: { from: 0, to: at("CVs") + 9 },
	// Then the camera dives into one applicant of the heap, in by "GitHub".
	dive: { from: at("CVs") + 6, to: at("CVs") + 29 },
	// Each part of that applicant comes alive on its word: the CV's pages as the camera arrives,
	// still on "CVs".
	pages: at("CVs") + 16,
	github: at("وGitHub") - 2,
	portfolios: at("وportfolios") - 2,
	// "وكله لازم يتراجع": the camera pulls back out to the whole heap, and the count of those
	// reviewed lifts over it.
	back: { from: at("وكله") - 8, to: at("وكله") + 18 },
	count: at("وكله") + 4,
	end: scenes.sea.duration,
};
