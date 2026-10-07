import { scenes, word } from "@/projects/explainer/timeline";

function say({ text, nth }: { text: string; nth?: number }) {
	return word({ scene: "cheaters", text, nth });
}

const who = say({ text: "واللي" });
const met = say({ text: "قابلناهم" });
const many = say({ text: "كتير" });
const answering = say({ text: "بيجاوب" });
const them = say({ text: "عنهم" });
const task = say({ text: "task" });
const project = say({ text: "project" });
const interview = say({ text: "الإنترفيو" });

// The scene's beats, in frames from its first frame, each landing on Ahmed's words.
export const beat = {
	// The card's three checks tick in on "واللي قابلناهم".
	tick: { task: who.from, project: met.from, interview: met.from + 6 },
	// The photo's corner folds back from "كتير", then the sticker lifts off before "عنهم".
	fold: { from: many.from, to: answering.from - 2 },
	lift: { from: answering.from - 2, to: them.from },
	// The card turns red as the peel completes.
	alarm: them.from - 2,
	// The card shrinks into the right column once the line ends.
	shrink: { from: them.to + 1, to: task.from - 3 },
	// Each reveal slides in just before its word.
	reveal: { task: task.from - 3, project: project.from - 3, interview: interview.from - 3 },
	// The matching check on the card flips to a red X on the word itself.
	flip: { task: task.from, project: project.from, interview: interview.from },
	end: scenes.cheaters.duration,
};
