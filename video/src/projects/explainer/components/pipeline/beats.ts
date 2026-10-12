import { interpolate } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { localized } from "@/projects/explainer/language";
import { type Said, word } from "@/projects/explainer/timeline";

/** The frames the scene moves on, each a few frames ahead of the word it lands on. */
export const beats = localized((language) => {
	const at = (said: Said) => word({ scene: "pipeline", said, language });
	const gone = at({ ar: "تكلمه", en: "calling" }).to;

	return {
		// Frame 0 is a cut: the river draws in from its source at once, the shortlist deals in
		// after.
		river: 0,
		draw: 22,
		cards: 6,
		// "أحسن حد" ("the best person"): the first of the five lifts.
		best: at({ ar: "أحسن", en: "best" }).from - 2,
		// After "تكلمه" ("calling"): the river and the shortlist step away, the end card opens.
		away: gone,
		bloom: gone + 2,
		// Once the river has cleared, so the logo never sits over it.
		logo: gone + 10,
		// "سجل" ("Join"): the button rises in under the logo.
		button: at({ ar: "سجل", en: "Join" }).from - 2,
		// "إكس هاير دوت نت" ("xhire.net"): the address, under the button.
		address: at({ ar: "إكس", en: "xhire.net" }).from - 2,
		// "وخد خصم عشرين في المية" ("and get 20% off"): the discount tag opens inside the button.
		discount: at({ ar: "خصم", en: "20%" }).from - 2,
	};
});

/** How far the river and the shortlist have stepped away: 0 still there, 1 gone. */
export function leaving(frame: number): number {
	return interpolate(frame, [beats.away, beats.away + 10], [0, 1], { ...clamp, easing: glide });
}
