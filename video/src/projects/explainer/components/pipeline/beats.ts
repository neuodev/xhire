import { interpolate } from "remotion";
import { clamp, glide } from "@/projects/explainer/components/motion";
import { localized } from "@/projects/explainer/language";
import { type Said, word } from "@/projects/explainer/timeline";

/** The email typed into the end card's field, one letter a frame. */
export const EMAIL = "galal@xhire.net";

/**
 * How the end card comes in: each of its five lines fades in and rises 16 px over 14 frames,
 * the next one 2 frames after it, top to bottom, so the field (the fourth) is in by
 * card + 3 x 2 + 14 = card + 20.
 */
export const ENTER = { frames: 14, stagger: 2, rise: 16 };

/** Which of the card's lines the email field is, counting from 0 (the logo). */
const FIELD_LINE = 3;

/** The frames the scene moves on, each a few frames ahead of the word it lands on. */
export const beats = localized((language) => {
	const at = (said: Said) => word({ scene: "pipeline", said, language });
	const gone = at({ ar: "تكلمه", en: "calling" }).to;
	const card = gone + 8;
	const settled = card + FIELD_LINE * ENTER.stagger + ENTER.frames;
	const typed = Math.max(at({ ar: "سجل", en: "Join" }).from + 2, settled + 2);
	const waitlist = at({ ar: "waitlist", en: "waitlist" }).to;
	const last = at({ ar: "علينا", en: "us" }).to;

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
		// As the river clears: the whole card comes in at once, top to bottom.
		card,
		// "سجل" ("Join"), once the field is in: the email types into it, a letter a frame,
		// 15 letters in half a second.
		typed,
		// The end of "waitlist", once the email is in: the button presses.
		// Arabic: "تكلمه" ends at scene frame 108 → card 116, field in by 136; "سجل" at 136 →
		// typing 138 to 153; "waitlist" ends at 170 → press 170.
		// English: "calling" ends at 146 → field in by 174; "Join" at 166 → typing 176 to 191.
		press: Math.max(waitlist, typed + EMAIL.length + 2),
		// 8 frames after the voice's last word: the film fades to black.
		// Arabic: "علينا" ends at scene frame 204 (film 2003) → fade from 212 (film 2011).
		fade: last + 8,
	};
});

/** How far the river and the shortlist have stepped away: 0 still there, 1 gone. */
export function leaving(frame: number): number {
	return interpolate(frame, [beats.away, beats.away + 10], [0, 1], { ...clamp, easing: glide });
}
