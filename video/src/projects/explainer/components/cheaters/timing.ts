import { localized } from "@/projects/explainer/language";
import { type Said, scenesFor, word } from "@/projects/explainer/timeline";

/** The scene's beats, in frames from its first frame, each landing on the voice's words. */
export const beat = localized((language) => {
	const say = (said: Said) => word({ scene: "cheaters", said, language });
	const task = say({ ar: "task", en: "task" });
	const solved = say({ ar: "محلول", en: "Solved" });
	const ai = say({ ar: "AI", en: "AI" });
	const interview = say({ ar: "interview", en: "interview" });
	const answering = say({ ar: "بيجاوب", en: "answers" });

	return {
		// Each reveal slides in just before its question: "والـ technical task؟", "وفي الـ
		// interview؟" ("The technical task?", "The interview?").
		reveal: { task: task.from - 8, interview: interview.from - 8 },
		// The proof lands on the answer: on "محلول" ("Solved") a grey chip says the code was
		// written with AI, a plain fact; on "AI" its filler comments are marked red and a red chip
		// names the real fault, poor quality. "الـ AI بيجاوب" ("The AI answers") opens the hidden
		// screen.
		flip: { task: solved.from, interview: answering.from - 4 },
		poor: ai.from,
		end: scenesFor(language).cheaters.duration,
	};
});
