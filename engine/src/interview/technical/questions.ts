import { choice, each, questions, render, when } from "@xhire/common";
import type { InterviewSection } from "@xhire/db/schemas";

import {
	CHANGE,
	COMPLEXITY,
	CORRECTNESS,
	DELIBERATENESS,
	EDGE_CASES,
	EFFICIENCY,
	EXPLANATION,
	INDEPENDENCE,
	MATCHES_TRUTH,
	RESPONSIBILITY,
	UNDERSTANDING,
} from "@/interview/technical/criteria";
import {
	codingPrompt,
	isAsked,
	listWeighed,
	reviewPrompt,
	type TechnicalEvidence,
} from "@/interview/technical/state";

/**
 * The questions Clef answers about a technical interview, one request per half, over the texts state.ts
 * builds (docs/interview/technical/evaluation.md).
 *
 * - The review: one per thing it tests, each asked only when one of its sections has a question done, so a
 *   section never reached lowers the confidence rather than the score (scoring/technical.ts). Then one per
 *   question weighed against what its lines really do, which weighs nothing at first. A plan's must
 *   questions fit 27 minutes, so far under Clef's 64 a request.
 * - The coding question: all six, whenever the half is judged.
 */

/**
 * Whether one of the sections has a question asked, which is what asks about them. A question the
 * candidate asked to skip counts, so skipping lowers the score rather than leaving the section out:
 *
 *   code-reading, one question done                       → true
 *   code-reading, one question skipped once asked         → true
 *   assessment-walkthrough and code-reading, all pending  → false
 *   sections the plan does not have                       → false
 */
function hasAsked(...names: string[]) {
	return ({ sections }: { sections: readonly InterviewSection[] }) =>
		sections.some((section) => names.includes(section.name) && section.questions.some(isAsked));
}

/** How well they understand what their code does. */
const understanding = choice({
	id: "understanding",
	instructions:
		"In the transcript (@transcript), where the candidate walks through their code and the interviewer asks what its lines do (@plan), how well does what they say match what the lines really do?",
	options: UNDERSTANDING,
});

/** How deliberate the decisions in their code are. */
const deliberateness = choice({
	id: "deliberateness",
	instructions:
		"In the transcript (@transcript), where the interviewer asks about the decisions in their code (@plan), how deliberate are the candidate's reasons for them?",
	options: DELIBERATENESS,
});

/** Whether they own what is weak in their code. */
const responsibility = choice({
	id: "responsibility",
	instructions:
		"In the transcript (@transcript), where the interviewer asks about what is weak in their code and what they trust least (@plan), does the candidate own it?",
	options: RESPONSIBILITY,
});

/** Whether they find where a changed requirement goes. */
const change = choice({
	id: "change",
	instructions:
		"In the transcript (@transcript), where the interviewer gives a changed requirement (@plan), does the candidate find where it goes in their code and what it breaks?",
	options: CHANGE,
});

/** One question per question weighed against its truth, compared later with what the interviewer heard. */
const matchesTruth = each(
	"weighed",
	choice({
		id: "question-{n}",
		instructions:
			'In the transcript (@transcript), how does the candidate\'s answer to "{item}" compare with what its lines really do (@plan)?',
		variables: { n: render.number(), item: render.string() },
		options: MATCHES_TRUTH,
	}),
);

/** The review's questions, as renderReviewQuestions fills them. */
const REVIEW = questions(
	when(hasAsked("assessment-walkthrough", "code-reading"), understanding),
	when(hasAsked("decisions"), deliberateness),
	when(hasAsked("weak-spots", "ownership"), responsibility),
	when(hasAsked("change"), change),
	matchesTruth,
).about(reviewPrompt);

/** Whether their best solution solves the question. */
const correctness = choice({
	id: "correctness",
	instructions:
		"Does the best of the candidate's solutions (@solutions) solve the question (@question), as its statement, examples and constraints define it?",
	options: CORRECTNESS,
});

/** How efficient the best solution they reached is. */
const efficiency = choice({
	id: "efficiency",
	instructions:
		"How efficient is the best solution the candidate reached (@solutions, and what they said in @transcript), against the reference solution's complexity (@reference)?",
	options: EFFICIENCY,
});

/** Whether the complexity they state matches their code. */
const complexity = choice({
	id: "complexity",
	instructions:
		"In the transcript (@transcript), does the time and space complexity the candidate states for each solution match its code (@solutions)?",
	options: COMPLEXITY,
});

/** How clearly they explain how a solution works. */
const explanation = choice({
	id: "explanation",
	instructions:
		"In the transcript (@transcript), how clearly does the candidate explain how their solutions work (@solutions)?",
	options: EXPLANATION,
});

/** Whether they find the cases a solution could miss. */
const edgeCases = choice({
	id: "edge-cases",
	instructions:
		"In the transcript (@transcript), does the candidate find the cases their solutions (@solutions) could miss, as the question's constraints allow them (@question)?",
	options: EDGE_CASES,
});

/** How much the interviewer's questions steered them. */
const independence = choice({
	id: "independence",
	instructions:
		"In the transcript (@transcript), how much did the interviewer's questions steer the candidate to their solutions (@solutions)?",
	options: INDEPENDENCE,
});

/** The coding question's questions. */
const CODING = questions(
	correctness,
	efficiency,
	complexity,
	explanation,
	edgeCases,
	independence,
).about(codingPrompt);

/**
 * The review's questions for this interview:
 *
 *   code-reading and decisions done, change pending, 3 questions with a truth started
 *   → understanding, deliberateness, question-1, question-2, question-3
 */
export function renderReviewQuestions(evidence: Pick<TechnicalEvidence, "sections">) {
	return REVIEW.render({
		sections: evidence.sections,
		weighed: listWeighed(evidence.sections).map((weighed) => weighed.question),
	});
}

/**
 * The coding question's questions, the same for every interview whose coding half is judged:
 *
 *   → correctness, efficiency, complexity, explanation, edge-cases, independence
 */
export function renderCodingQuestions() {
	return CODING.render();
}
