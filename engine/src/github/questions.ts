import { choice, each, questions, render, when } from "@xhire/common";
import { REPOSITORY_QUESTIONS } from "@xhire/db/schemas";

import type { Answers } from "@/clients/clef";
import {
	COMMIT_STREAM,
	COMPLEXITY,
	DOCS,
	ERROR_HANDLING,
	MAX_PICKED,
	PICK,
	PICK_THRESHOLD,
	PULL_REQUEST_KIND,
	SECURITY,
	STRUCTURE,
	TESTING,
} from "@/github/criteria";
import type { Repository } from "@/github/profile";
import type { RepositoryCode } from "@/github/repository";
import { pickPrompt, pullRequestsPrompt, repositoryPrompt } from "@/github/state";

/**
 * The questions Clef answers about a GitHub, declared with @xhire/common's question builder,
 * over the texts state.ts builds. First, which repositories are worth reading closely: one
 * question per repository, against the job, the repositories numbered to match the ids here.
 * Then, for each one picked, how it is built: seven questions, one request a repository, with
 * no job, as they judge craft, not fit. Last, what kind of change each of their pull requests
 * to others' repositories makes, in one request.
 */

/**
 * The ids the answers come back under: pick-1, pick-2, …; then a repository's, which the
 * recruiter's page and tools read it by (@xhire/db's REPOSITORY_QUESTIONS); then kind-1, kind-2, …
 *   QUESTION.pick(2) → "pick-2";  QUESTION.errorHandling → "error-handling"
 */
export const QUESTION = {
	pick: (n: number) => `pick-${n}`,
	...REPOSITORY_QUESTIONS,
	kind: (n: number) => `kind-${n}`,
} as const;

const pick = choice({
	id: "pick-{n}",
	instructions:
		"Repository {n}: is it worth reading closely, to see how the candidate builds software, for the job they applied to (@job)?",
	variables: { n: render.number() },
	options: PICK,
});

/** Which repositories to read closely: pickQuestions.render({ repositories }). */
export const pickQuestions = questions(each("repositories", pick)).about(pickPrompt);

const kind = choice({
	id: "kind-{n}",
	instructions:
		"Pull request {n} (@pull-requests): what kind of change does it make? Judge from its title, description and size.",
	variables: { n: render.number() },
	options: PULL_REQUEST_KIND,
});

/**
 * What kind of change each of their pull requests to others' repositories makes:
 * pullRequestQuestions.render({ pullRequests }).
 */
export const pullRequestQuestions = questions(each("pullRequests", kind)).about(pullRequestsPrompt);

const complexity = choice({
	id: QUESTION.complexity,
	instructions:
		"What kind of project is this repository? Judge what it does and the engineering it took, from its README, tree, manifests and code.",
	options: COMPLEXITY,
});

const commits = choice({
	id: QUESTION.commits,
	instructions:
		"How do the candidate's commits (@commits) build the project: their size, and what their messages say?",
	options: COMMIT_STREAM,
});

const docs = choice({
	id: QUESTION.docs,
	instructions:
		"How well is the repository documented, in its README (@readme) and any other docs in its tree (@tree)?",
	options: DOCS,
});

const structure = choice({
	id: QUESTION.structure,
	instructions:
		"How is the repository's code organised, from its tree (@tree), manifests and tooling?",
	options: STRUCTURE,
});

const testing = choice({
	id: QUESTION.testing,
	instructions:
		"How well is the repository tested, from its test files (@tests), and the counts and CI in its tree (@tree)?",
	options: TESTING,
});

const errorHandling = choice({
	id: QUESTION.errorHandling,
	instructions:
		"In the source files shown (@sources), how does the code handle errors and failure?",
	options: ERROR_HANDLING,
});

const security = choice({
	id: QUESTION.security,
	instructions:
		"How well do the repository's code and setup guard against attack and leaks: the source files shown (@sources), files that look like committed secrets, and how its dependencies are kept up to date (@tree)?",
	options: SECURITY,
});

/** Whether they made commits there to judge: the commits question is asked only then. */
export const hasCommits = ({ code }: { code: RepositoryCode }) => code.commits.length > 0;

/** Whether there is source code to judge: error handling is asked only then. */
export const hasSources = ({ code }: { code: RepositoryCode }) => code.sources.length > 0;

/** How a repository read closely is built: repositoryQuestions.render({ code }). */
export const repositoryQuestions = questions(
	complexity,
	when(hasCommits, commits),
	docs,
	structure,
	testing,
	when(hasSources, errorHandling),
	security,
).about(repositoryPrompt);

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
