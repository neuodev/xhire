import { batch } from "@xhire/common";

import { OPEN_SOURCE, PROFILE, README_BATCH, READMES, searches } from "@/activities/github/queries";
import {
	type Listed,
	OpenSourceDataSchema,
	ProfileDataSchema,
	ReadmesDataSchema,
} from "@/activities/github/schema";
import { ask, type Judgement } from "@/clients/clef";
import { graphql } from "@/clients/github";
import { README_OPENING_CHARACTERS } from "@/github/criteria";
import type { GithubProfile, PullRequest, Repository } from "@/github/profile";
import { pickQuestions, pullRequestQuestions, repositoryQuestions } from "@/github/questions";
import type { RepositoryCode } from "@/github/repository";
import { pickState, pullRequestsState, repositoryState } from "@/github/state";
import { cut, type JobBrief } from "@/screening/job";

/**
 * The GitHub activities: reading a candidate's public GitHub through GitHub's GraphQL API, and
 * asking Clef about it. A repository Clef picks is read closely in repository.ts.
 */

export { readGithubRepository } from "@/activities/github/repository";

/**
 * Their GitHub: the contribution calendar, the repositories they own with the opening of each
 * README, and what they gave to others' repositories. Null for a username that names no user,
 * such as an organisation's: screening then reports the GitHub as unreadable. The searches and
 * the READMEs are read together once the user is known, as GitHub refuses to search the work
 * of a user that does not exist.
 */
export async function readGithubProfile(username: string): Promise<GithubProfile | null> {
	const profile = await graphql(PROFILE, { login: username }, ProfileDataSchema);
	if (profile === null) return null;
	const [openSource, repositories] = await Promise.all([
		graphql(OPEN_SOURCE, searches(profile.username), OpenSourceDataSchema),
		withReadmes(profile.repositories),
	]);
	return { ...profile, repositories, openSource };
}

/** The repositories with the opening of their README, read README_BATCH at a time, together. */
async function withReadmes(listed: readonly Listed[]): Promise<Repository[]> {
	const read = await Promise.all(batch(listed, README_BATCH).map(readmeBatch));
	return read.flat();
}

/** One batch's repositories with their README, in one query, by their ids. */
async function readmeBatch(listed: readonly Listed[]): Promise<Repository[]> {
	const ids = listed.map(({ id }) => id);
	const found = await graphql(READMES, { ids }, ReadmesDataSchema);
	return listed.map(({ id: _, ...repository }, index) => ({
		...repository,
		readme: opening(found.at(index)),
	}));
}

/**
 * The opening of a repository's README, cut at README_OPENING_CHARACTERS: README.md, or
 * readme.md without one. Null for none, an empty one, or a repository GitHub did not answer.
 */
function opening(found: { upper: string | null; lower: string | null } | undefined): string | null {
	if (found === undefined) return null;
	const text = [found.upper, found.lower].find(
		(readme): readme is string => readme !== null && readme.trim().length > 0,
	);
	if (text === undefined) return null;
	return cut(text.trim(), README_OPENING_CHARACTERS);
}

/**
 * Asks Clef which of their repositories are worth reading closely (github/questions.ts), with
 * the job next to them. The workflow picks from the answers (`picked`). With no repository,
 * Clef is not called, and the answers are empty.
 */
export async function pickGithubRepositories({
	brief,
	repositories,
}: {
	brief: JobBrief;
	repositories: Repository[];
}): Promise<Judgement> {
	const read = pickState({ brief, repositories });
	const questions = pickQuestions.render({ repositories });
	if (Object.keys(questions).length === 0) return { answers: {}, read };
	return { answers: await ask({ state: read, questions, images: [] }), read };
}

/**
 * Asks Clef how a repository read closely is built (github/questions.ts,
 * repositoryQuestions), over its text (repositoryState): complexity, docs, structure and
 * testing always; their commits when they made some there; error handling when there is source
 * code to read. No job: these judge craft, not fit.
 */
export async function judgeGithubRepository({
	repository,
	code,
}: {
	repository: Repository;
	code: RepositoryCode;
}): Promise<Judgement> {
	const read = repositoryState({ repository, code });
	const questions = repositoryQuestions.render({ code });
	return { answers: await ask({ state: read, questions, images: [] }), read };
}

/**
 * Asks Clef what kind of change each of their latest pull requests to others' repositories
 * makes (github/questions.ts, pullRequestQuestions): docs, maintenance, a fix or a feature.
 * With none, Clef is not called, and the answers are empty.
 */
export async function judgeGithubPullRequests({
	pullRequests,
}: {
	pullRequests: PullRequest[];
}): Promise<Judgement> {
	const read = pullRequestsState({ pullRequests });
	const questions = pullRequestQuestions.render({ pullRequests });
	if (Object.keys(questions).length === 0) return { answers: {}, read };
	return { answers: await ask({ state: read, questions, images: [] }), read };
}
