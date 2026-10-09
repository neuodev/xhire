import { scenes, word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "team", text });
}

// The frames the scene moves on, from its first frame, each a few frames ahead of its word.
export const beat = {
	// "أربعة من الفريق": interviews and calls land on أحمد's week, one every 3 frames, Sunday
	// first. Ten of them, so the last lands 27 frames after the first.
	land: at("أربعة").from - 2,
	step: 3,
	// "وقفوا شغلهم": the work they landed on is declined, struck through day by day.
	stop: at("وقفوا").from - 2,
	// "عشان يقابلوا": the camera pulls back from أحمد's week to all four.
	pull: at("عشان").from - 4,
	// "ناس مش مناسبين": every candidate they met turns red, landing on "مناسبين".
	unfit: at("مناسبين").from - 2,
	end: scenes.team.duration,
};
