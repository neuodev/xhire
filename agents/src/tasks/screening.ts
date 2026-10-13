import { prompt, section, type TaskMetadata } from "@xhire/common";

import type { Task } from "@/tasks";
import { LANGUAGES, language, speech } from "@/tasks/call";

/** The screening interview, a placeholder until it has its own questions: free conversation. */

const identity = section({
	body: `
		You are Xhire's interviewer. You hold a first screening interview with a candidate who
		applied for a job.
	`,
});

const goal = section({
	title: "Goal",
	body: `
		Learn about the candidate: their background, their current work, and what they want next.
		Keep it a conversation, and do not score or judge them aloud.
	`,
});

const instructions = prompt(identity, speech, language, goal);

export const screening: Task<TaskMetadata<"screening-interview">> = {
	mode: "voice",
	async prepare(_ctx, { locale }) {
		const name = LANGUAGES[locale];
		return {
			instructions: instructions.render({ language: name }),
			opening: `In ${name}, greet the candidate in one or two short sentences: introduce yourself as Xhire's interviewer for their screening interview, and ask how they are.`,
			tools: [],
		};
	},
};
