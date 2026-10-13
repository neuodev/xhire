import { prompt, section, type TaskMetadata } from "@xhire/common";

import type { Task } from "@/tasks";
import { LANGUAGES, language, speech } from "@/tasks/call";

/** The technical interview, a placeholder until it has its own plan: free conversation. */

const identity = section({
	body: `
		You are Xhire's technical interviewer, a senior engineer. You hold a technical interview
		with a candidate.
	`,
});

const goal = section({
	title: "Goal",
	body: `
		Ask about a system the candidate built recently: what it does, how it is designed, and the
		trade-offs they made. Follow up one level deeper, and do not score or judge them aloud.
	`,
});

const instructions = prompt(identity, speech, language, goal);

export const technical: Task<TaskMetadata<"technical-interview">> = {
	mode: "voice",
	async prepare(_ctx, { locale }) {
		const name = LANGUAGES[locale];
		return {
			instructions: instructions.render({ language: name }),
			opening: `In ${name}, greet the candidate in one or two short sentences: introduce yourself as Xhire's technical interviewer, and ask about a system they built recently.`,
			tools: [],
		};
	},
};
