import { choice, questions } from "@xhire/common";

import { ACCOMPLISHMENTS, EXPERIENCE, GAP, GROWTH, RELEVANCE, SENIORITY } from "@/cv/criteria";
import { cvPrompt } from "@/cv/state";

/**
 * The questions Clef answers about a CV, declared with @xhire/common's question builder, each
 * read against the job (@job) in the text Clef reads (state.ts, cvPrompt). All are asked of
 * every CV with text, in one request: experience says whether the others have anything to read.
 */

/** The ids the answers come back under. */
export const QUESTION = {
	experience: "experience",
	relevance: "experience-relevance",
	accomplishments: "accomplishments",
	growth: "growth",
	gap: "gap",
	seniority: "seniority",
} as const;

const experience = choice({
	id: QUESTION.experience,
	instructions: "What work experience does the candidate's CV list?",
	options: EXPERIENCE,
});

const relevance = choice({
	id: QUESTION.relevance,
	instructions:
		"How close is the work on the candidate's CV to the job they applied to (@job)? Judge the kind of work, not its seniority.",
	options: RELEVANCE,
});

const accomplishments = choice({
	id: QUESTION.accomplishments,
	instructions:
		"How clearly does the candidate's CV state what they achieved in their roles, not just what they did?",
	options: ACCOMPLISHMENTS,
});

const growth = choice({
	id: QUESTION.growth,
	instructions:
		"Across the roles on the candidate's CV, oldest to newest, how has their responsibility changed?",
	options: GROWTH,
});

const gap = choice({
	id: QUESTION.gap,
	instructions:
		"What is the longest stretch the candidate's CV leaves uncovered: between their studies and their first role, between two roles, or from the end of their last role until today? Anything the CV lists covers time: a job, study, military service, freelance work or a project of their own.",
	options: GAP,
});

const seniority = choice({
	id: QUESTION.seniority,
	instructions:
		"What seniority does the candidate's recent work show? Judge the scope and responsibility of the work, not titles or years alone.",
	options: SENIORITY,
});

/** Everything Clef is asked about a CV: cvQuestions.render(). */
export const cvQuestions = questions(
	experience,
	relevance,
	accomplishments,
	growth,
	gap,
	seniority,
).about(cvPrompt);
