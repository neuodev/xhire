import { scenes, word } from "@/projects/explainer/timeline";

function at(text: string) {
	return word({ scene: "interviews", text });
}

// The frames the scene moves on, each a few frames ahead of the word it lands on.
export const beats = {
	// "وبعدها live interview": the call is on from the cut; the interviewer asks its question
	// while Ahmed names the interview.
	asks: at("live").from - 2,
	asked: at("interview").to,
	// "بالعربي": the question's language shows.
	arabic: at("بالعربي").from - 2,
	// "أو بالإنجليزي": the same call switches to English and asks again.
	english: at("بالإنجليزي").from - 2,
	answered: at("بالإنجليزي").to + 8,
	// "ومش واحد": the call shrinks to the centre and becomes one small call (in by frame 134).
	shrink: at("ومش").from - 2,
	small: at("واحد").from + 2,
	// "ورا التاني": it takes its place in a hub of calls popping in around it, so the hub is
	// whole (about 16 frames later) before "كلهم في نفس الوقت" and holds on screen to the cut:
	// from frame 135 to 198, rather than the last 35 frames.
	hub: at("التاني").from - 2,
	// "كلهم": every call is live, activity running out along the spokes.
	full: at("كلهم").from,
	end: scenes.interviews.duration,
};
