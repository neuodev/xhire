import { choice, each, questions, render, when } from "@xhire/common";
import {
	type InterviewQuestion,
	type InterviewSection,
	SCREENING_QUESTIONS,
} from "@xhire/db/schemas";

import {
	AI_JUDGEMENT,
	ANSWERED,
	COLLABORATION,
	EXPERIENCE,
	OWNERSHIP,
	PROBLEM_SOLVING,
	STANDS_BEHIND_CV,
	TECHNICAL_DEPTH,
} from "@/interview/screening/criteria";
import { isDone, type ScreeningEvidence, screeningPrompt } from "@/interview/screening/state";

/**
 * The questions Clef answers about a screening interview, over the text state.ts builds. One per thing the
 * call tests, each asked only when its section has a question done, so a section never reached lowers the
 * confidence rather than the score (scoring/screening.ts). Whether they stand behind their CV is always asked,
 * as every application has one. Then one per question asked, which weighs nothing at first: it is there to
 * read and tune from. Far under Clef's 64 a request: a plan's must questions fit 13 minutes.
 */

/** The plan's questions the interviewer started, as the sections hold them. */
export function listAsked(sections: readonly InterviewSection[]): InterviewQuestion[] {
	return sections
		.flatMap((section) => section.questions)
		.filter((question) => question.startedAt !== null);
}

/**
 * Whether the section has a question done, which is what asks about it:
 *
 *   culture-fit, one question done → true
 *   culture-fit, all pending       → false
 *   a section the plan does not have → false
 */
function hasDone(name: string) {
	return ({ sections }: { sections: readonly InterviewSection[] }) =>
		sections.some((section) => section.name === name && section.questions.some(isDone));
}

/** How real the experience they described is. */
const experience = choice({
	id: SCREENING_QUESTIONS.experience,
	instructions:
		"In the transcript (@transcript), where the candidate walks through their past roles, how real is the experience they describe, for the job (@job)?",
	options: EXPERIENCE,
});

/** How much of it was their own. */
const ownership = choice({
	id: SCREENING_QUESTIONS.ownership,
	instructions:
		"In the transcript (@transcript), where the candidate walks through their past roles, how much do they say of what they did themselves?",
	options: OWNERSHIP,
});

/** How deep their technical answers go. */
const technicalDepth = choice({
	id: SCREENING_QUESTIONS.technicalDepth,
	instructions:
		"In the transcript (@transcript), where the interviewer asks about the tools and technologies they used (@plan), how deep do the candidate's answers go?",
	options: TECHNICAL_DEPTH,
});

/** How they judge AI's work. */
const aiJudgement = choice({
	id: SCREENING_QUESTIONS.aiJudgement,
	instructions:
		"In the transcript (@transcript), where the interviewer asks about AI in their everyday work (@plan), how does the candidate judge what it gives them?",
	options: AI_JUDGEMENT,
});

/** How they work with people. */
const collaboration = choice({
	id: SCREENING_QUESTIONS.collaboration,
	instructions:
		"In the transcript (@transcript), where the interviewer asks about feedback and how they like to work (@plan), how specific is what the candidate says about working with people?",
	options: COLLABORATION,
});

/** How they worked through what they told of. */
const problemSolving = choice({
	id: SCREENING_QUESTIONS.problemSolving,
	instructions:
		"In the transcript (@transcript), where the interviewer asks about past situations (@plan), how did the candidate work through the ones they told of?",
	options: PROBLEM_SOLVING,
});

/** Whether what they said backs up what their CV claims. */
const standsBehindCv = choice({
	id: SCREENING_QUESTIONS.standsBehindCv,
	instructions:
		"Does the candidate stand behind their CV (@cv)? Compare what they said in the transcript (@transcript) with what the CV claims, using what the analysis found (@analysis) to see where to look. Judge only claims the call touched.",
	options: STANDS_BEHIND_CV,
});

/** One question per question asked, compared later with what the interviewer heard. */
const answered = each(
	"asked",
	choice({
		id: "question-{n}",
		instructions:
			'In the transcript (@transcript), how directly did the candidate answer "{item}"? Judge it against what a strong answer shows (@plan).',
		variables: { n: render.number(), item: render.string() },
		options: ANSWERED,
	}),
);

/** The interview's questions, as renderScreeningQuestions fills them. */
const QUESTIONS = questions(
	when(hasDone("resume-walkthrough"), experience),
	when(hasDone("resume-walkthrough"), ownership),
	when(hasDone("technical-skills"), technicalDepth),
	when(hasDone("ai-in-daily-work"), aiJudgement),
	when(hasDone("culture-fit"), collaboration),
	when(hasDone("past-situations"), problemSolving),
	standsBehindCv,
	answered,
).about(screeningPrompt);

/**
 * The questions for this interview:
 *
 *   resume-walkthrough done, culture-fit pending, 2 questions started
 *   → experience, ownership, stands-behind-cv, question-1, question-2
 */
export function renderScreeningQuestions(evidence: ScreeningEvidence) {
	return QUESTIONS.render({
		sections: evidence.sections,
		asked: listAsked(evidence.sections).map((asked) => asked.question),
	});
}
