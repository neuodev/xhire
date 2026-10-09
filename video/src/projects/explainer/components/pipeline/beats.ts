import { interpolate } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "pipeline", text });
}

const gone = at("تكلمه").to;

// The frames the scene moves on, each a few frames ahead of the word it lands on.
export const beats = {
	// Frame 0 is a cut: the river draws in from the right at once, the shortlist deals in after.
	river: 0,
	draw: 22,
	cards: 6,
	// "أحسن حد": the first of the five lifts.
	best: at("أحسن").from - 2,
	// After "تكلمه": the river and the shortlist step away, the end card opens.
	away: gone,
	bloom: gone + 2,
	// Once the river has cleared, so the logo never sits over it.
	logo: gone + 10,
	// "سجل": the button rises in under the logo.
	button: at("سجل").from - 2,
	// "إكس هاير دوت نت": the address, under the button.
	address: at("إكس").from - 2,
	// "وخد خصم عشرين في المية": the discount tag opens inside the button.
	discount: at("خصم").from - 2,
};

// How far the river and the shortlist have stepped away: 0 still there, 1 gone.
export function leaving(frame: number): number {
	return interpolate(frame, [beats.away, beats.away + 10], [0, 1], { ...clamp, easing: glide });
}
