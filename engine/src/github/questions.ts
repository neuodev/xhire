import { choice, each, questions, render } from "@xhire/common";

import type { Answers } from "@/clients/clef";
import { MAX_PICKED, PICK, PICK_THRESHOLD } from "@/github/criteria";
import type { Repository } from "@/github/profile";

/**
 * The questions Clef answers about a GitHub, declared with @xhire/common's question builder.
 * First, which repositories are worth reading closely: one question per repository, against
 * the job, over the text state.ts builds, which numbers the repositories to match the ids
 * here.
 */

/** The ids the answers come back under: pick-1, pick-2, … */
export const QUESTION = {
	pick: (n: number) => `pick-${n}`,
} as const;

const pick = choice({
	id: "pick-{n}",
	instructions:
		"Repository {n}: is it worth reading closely, to see how the candidate builds software, for the job they applied to (# Job)?",
	variables: { n: render.number() },
	options: PICK,
});

/** Which repositories to read closely: pickQuestions.render({ repositories }). */
export const pickQuestions = questions(each("repositories", pick));

/** The probability Clef gave an option; one it left out of its answer had none. */
function probability(answer: Record<string, number>, option: keyof typeof PICK): number {
	const given = answer[option];
	if (given === undefined) return 0;
	return given;
}

/**
 * The repositories to read closely, from Clef's answers to pickQuestions: the ones it finds
 * more likely worth it than not (skip under PICK_THRESHOLD), most worth it first, at most
 * MAX_PICKED. The least likely skipped comes first, so `interesting` and `relevant` count
 * alike; between two as likely skipped, the more relevant, then the one pushed to last (the
 * profile's order, which the sort keeps).
 *
 *   pick-1 { skip: 0.9, … }                     → left out
 *   pick-2 { skip: 0.1, interesting: 0.9 }      → second
 *   pick-3 { skip: 0.1, relevant: 0.9 }         → first: as worth it, and relevant
 */
export function picked(repositories: readonly Repository[], answers: Answers): Repository[] {
	return repositories
		.flatMap((repository, index) => {
			const answer = answers[QUESTION.pick(index + 1)];
			if (answer === undefined) return [];
			const skip = probability(answer, "skip");
			if (skip >= PICK_THRESHOLD) return [];
			return [{ repository, skip, relevance: probability(answer, "relevant") }];
		})
		.sort((a, b) => a.skip - b.skip || b.relevance - a.relevance)
		.slice(0, MAX_PICKED)
		.map(({ repository }) => repository);
}
