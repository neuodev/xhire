import { scenes, word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "saved", text });
}

// The frames the scene moves on, from its first frame. The scene opens in the pause before
// "من غير", so the week has settled before anything moves, and ends in the pause after
// "مناسب", so the clean week holds still for a moment (من 21, غير 21, يضيع 46, وقته 60,
// مناسب 81).
export const beat = {
	// "من غير": the red interviews lift off the team's week, one every `STEP` frames, so the
	// viewer watches the week empty out: ten of them, the last leaving 27 frames after the first.
	lift: at("غير").from - 2,
	end: scenes.saved.duration,
};

// Frames between two interviews lifting off.
export const STEP = 3;

// Frames after an interview starts lifting before the work under it slides back and its
// strike lifts, so the work fills the space the interview leaves rather than meeting it.
export const RETURN = 4;
