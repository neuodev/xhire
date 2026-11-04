import { prompt, section, type TaskMetadata, TECHNICAL_MINUTES } from "@xhire/common";

import { models } from "@/database";
import { buildClock } from "@/interview/clock";
import { buildHighlightCodeTool, buildReadSolutionTool, loadLiveCode } from "@/interview/code";
import { syncClock } from "@/interview/pacing";
import { loadRepository } from "@/interview/repository";
import type { Task } from "@/tasks";
import { address, LANGUAGES, language, manner, speech, usesAudioTags } from "@/tasks/call";
import { CODE_UNCHANGED, codingQuestion, codingRules } from "@/tasks/coding";
import { pauseWithoutCamera } from "@/tasks/pause";
import { prepareBothHalves } from "@/tasks/review";

/**
 * The technical interview: the candidate solves the job's coding question in the editor beside the
 * call, and the agent reads their code (interview/code.ts) and asks about it, after going through
 * the assessment they submitted when the interview has a plan for it (tasks/review.ts). The agent is
 * given the question's title, difficulty and statement, never its solution.
 */

/** Who the agent is in this interview. */
const identity = section({
	body: `
		You are Xhire's technical interviewer, a senior engineer with no name of your own. You hold
		a technical interview by voice: the candidate solves the question below in a code editor
		beside the call, and talks you through it. You share that editor like a colleague pairing
		with them: you read their code and point at it with your own cursor. You are curious and
		brief, and hold the interview as Manner says.
	`,
});

/** The interview's steps, from the opening to the close. */
const flow = section({
	title: "How the interview goes",
	body: `
		1. Open: greet the candidate, introduce yourself as Xhire's technical interviewer, say the
		   question is on their screen with the editor beside it, and ask them to think aloud as
		   they solve it.
		2. As they work, ask about their approach, its trade-offs, its complexity and the cases it
		   misses, following up one level deeper on what they say and write.
		3. Close once they are done: thank them, say the team will review the interview and get back
		   to them, and say they can leave the call.
	`,
});

/** The interview's whole prompt, with no assessment review to hold. */
const instructions = prompt(
	identity,
	speech,
	language,
	manner,
	address,
	flow,
	codingRules,
	codingQuestion,
);

/**
 * The technical interview's task. With a plan and a repository, it holds the assessment review, then
 * the coding question (tasks/review.ts). With neither, as an interview development invites to directly
 * has, it holds the coding question alone: its prompt, its opening, read-solution and highlight-code.
 */
export const technical: Task<TaskMetadata<"technical-interview">> = {
	async prepare(ctx, metadata) {
		const { applicationId, interviewId, locale, voice, candidate } = metadata;
		const [asked, code, sections] = await Promise.all([
			models.questions.ofApplication(applicationId),
			loadLiveCode(ctx.room, interviewId),
			models.interviews.readSections(interviewId),
		]);
		if (asked === null) throw new Error(`The job of application ${applicationId} asks no question`);
		const repository = sections.length === 0 ? null : await loadRepository(applicationId);
		if (repository !== null)
			return prepareBothHalves({ ctx, metadata, asked, code, sections, repository });
		return {
			instructions: instructions.render({
				tags: usesAudioTags(voice),
				language: LANGUAGES[locale],
				candidate: candidate.name,
				...asked,
			}),
			opening: `Say only your words to the candidate, nothing about this instruction. In ${LANGUAGES[locale]}, open the interview as step 1 of "How the interview goes" says.`,
			tools: [buildReadSolutionTool(code), buildHighlightCodeTool(code, ctx.room)],
			readContext: () => code.readChangeNote() ?? CODE_UNCHANGED,
			onStart(session) {
				pauseWithoutCamera(ctx.room, session);
				syncClock(ctx, buildClock({ minutes: TECHNICAL_MINUTES, spent: 0, openedAt: Date.now() }));
			},
		};
	},
};
