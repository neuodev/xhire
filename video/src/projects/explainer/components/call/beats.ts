import { word } from "@/projects/explainer/timeline";

// Where a word starts, in frames from the scene's first frame.
function at(text: string): number {
	return word({ scene: "call", text }).from;
}

// The scene's beats, each landing just before Ahmed's word. With today's timings
// (يستاهل 18, بيعمله 30, screening 42, call 59), pick is frame 16, slide 26, focus 30,
// first 46, ask 54 and second 57.
export const beats = {
	// The shortlist rows come in.
	enter: 0,
	// "يستاهل": the deserving ones are ringed blue, the rest grey out.
	pick: at("يستاهل") - 2,
	// The column glides from the centre to the left, making room for the call.
	slide: at("يستاهل") + 8,
	// "بيعمله": the grey ones leave, the three close up and their calls start; the big call
	// and the CV open beside the one in the middle.
	focus: at("بيعمله"),
	// "screening": the first claim is checked and holds up.
	first: at("screening") + 4,
	// Xhire's question about the second claim shows under its voice, once the first has landed.
	ask: at("screening") + 12,
	// "call": the second claim is checked and does not.
	second: at("call") - 2,
};

// Frames a dot takes to travel from the voice to the claim it checks.
export const TRAVEL = 7;

// Frames each scene fades to the plain canvas over at its end.
export const FADE = 6;
