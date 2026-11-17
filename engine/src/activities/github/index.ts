import { batch, type ClefFiles } from "@xhire/common";
import { OPEN_SOURCE, PROFILE, README_BATCH, READMES, searches } from "@/activities/github/queries";
import {
	type Listed,
	OpenSourceDataSchema,
	ProfileDataSchema,
	ReadmesDataSchema,
} from "@/activities/github/schema";
import { queryGithub } from "@/clients/github";
import { README_OPENING_CHARACTERS } from "@/github/criteria";
import type { GithubProfile, PullRequest, Repository } from "@/github/profile";
import { pickQuestions, pullRequestQuestions, repositoryQuestions } from "@/github/questions";
import type { RepositoryCode } from "@/github/repository";
import { pickState, pullRequestsState, repositoryState } from "@/github/state";
import type { JobBrief } from "@/shared/job";
import { type Judgement, judge } from "@/shared/judge";
import { truncateText } from "@/shared/text";

/**
 * The GitHub activities: reading a candidate's public GitHub through GitHub's GraphQL API, and
 * asking Clef about it. A repository Clef picks is read closely in repository.ts.
 */

export { readGithubRepository } from "@/activities/github/repository";

/**
 * Their GitHub: the contribution calendar, the repositories they own with the opening of each
 * README, and what they gave to others' repositories. Null for a username that names no user,
 * such as an organisation's: analysis then reports the GitHub as unreadable. The searches and
 * the READMEs are read together once the user is known, as GitHub refuses to search the work
 * of a user that does not exist.
 */
export async function readGithubProfile(username: string): Promise<GithubProfile | null> {
	const profile = await queryGithub(PROFILE, { login: username }, ProfileDataSchema);
	if (profile === null) return null;
	const [openSource, repositories] = await Promise.all([
		queryGithub(OPEN_SOURCE, searches(profile.username), OpenSourceDataSchema),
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
	const found = await queryGithub(READMES, { ids }, ReadmesDataSchema);
	return listed.map(({ id: _, ...repository }, index) => ({
		...repository,
		readme: readReadmeOpening(found.at(index)),
	}));
}

/**
 * The opening of a repository's README, cut at README_OPENING_CHARACTERS: README.md, or
 * readme.md without one. Null for none, an empty one, or a repository GitHub did not answer.
 */
function readReadmeOpening(
	found: { upper: string | null; lower: string | null } | undefined,
): string | null {
	if (found === undefined) return null;
	const text = [found.upper, found.lower].find(
		(readme): readme is string => readme !== null && readme.trim().length > 0,
	);
	if (text === undefined) return null;
	return truncateText({ text: text.trim(), max: README_OPENING_CHARACTERS });
}

/**
 * Asks Clef which of their repositories are worth reading closely (github/questions.ts), with
 * the job next to them, the request kept in the bucket in `files`. The workflow picks from the
 * answers (`picked`). With no repository, Clef is not called, and the answers are empty.
 */
export async function pickGithubRepositories({
	brief,
	repositories,
	files,
}: {
	brief: JobBrief;
	repositories: Repository[];
	/** Where the request's files are kept (storage in @xhire/common). */
	files: ClefFiles;
}): Promise<Judgement> {
	return judge({
		files,
		state: pickState({ brief, repositories }),
		questions: pickQuestions.render({ repositories }),
	});
}

/**
 * Asks Clef how a repository read closely is built (github/questions.ts,
 * repositoryQuestions), over its text (repositoryState), the request kept in the bucket in `files`:
 * complexity, docs, structure, testing and security always; their commits when they made some
 * there; error handling when there is source code to read. No job: these judge craft, not fit.
 */
export async function judgeGithubRepository({
	repository,
	code,
	files,
}: {
	repository: Repository;
	code: RepositoryCode;
	/** Where the request's files are kept (storage in @xhire/common). */
	files: ClefFiles;
}): Promise<Judgement> {
	return judge({
		files,
		state: repositoryState({ repository, code }),
		questions: repositoryQuestions.render({ code }),
	});
}

/**
 * Asks Clef what kind of change each of their latest pull requests to others' repositories
 * makes (github/questions.ts, pullRequestQuestions): docs, maintenance, a fix or a feature, the
 * request kept in the bucket in `files`. With none, Clef is not called, and the answers are
 * empty.
 */
export async function judgeGithubPullRequests({
	pullRequests,
	files,
}: {
	pullRequests: PullRequest[];
	/** Where the request's files are kept (storage in @xhire/common). */
	files: ClefFiles;
}): Promise<Judgement> {
	return judge({
		files,
		state: pullRequestsState({ pullRequests }),
		questions: pullRequestQuestions.render({ pullRequests }),
	});
}
