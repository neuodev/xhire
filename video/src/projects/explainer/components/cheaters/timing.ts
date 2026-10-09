import { scenes, word } from "@/projects/explainer/timeline";

function say({ text, nth }: { text: string; nth?: number }) {
	return word({ scene: "cheaters", text, nth });
}

const task = say({ text: "task" });
const solved = say({ text: "محلول" });
const ai = say({ text: "AI" });
const interview = say({ text: "interview" });
const answering = say({ text: "بيجاوب" });

// The scene's beats, in frames from its first frame, each landing on Ahmed's words.
export const beat = {
	// Each reveal slides in just before its question: "والـ technical task؟", "وفي الـ interview؟".
	reveal: { task: task.from - 8, interview: interview.from - 8 },
	// The proof lands on the answer: on "محلول" a grey chip says the code was written with AI, a
	// plain fact; on "AI" its filler comments are marked red and a red chip names the real fault,
	// poor quality. "الـ AI بيجاوب" opens the hidden screen.
	flip: { task: solved.from, interview: answering.from - 4 },
	poor: ai.from,
	end: scenes.cheaters.duration,
};
