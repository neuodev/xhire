import { COMMITS, fileAlias, files } from "@/activities/github/queries";
import { CommitsDataSchema, FilesDataSchema, TreeDataSchema } from "@/activities/github/schema";
import { graphql, rest } from "@/clients/github";
import {
	COMMIT_BODY_CHARACTERS,
	COMMIT_WINDOW_YEARS,
	MANIFEST_CHARACTERS,
	README_CHARACTERS,
	SOURCE_CHARACTERS,
	TEST_CHARACTERS,
} from "@/github/criteria";
import type { Commit, FileText, RepositoryCode } from "@/github/repository";
import { choose, listing, type TreeFile, treeFacts } from "@/github/tree";
import { cut } from "@/screening/job";

/**
 * Reading a repository Clef picked, closely: its whole tree, through the REST API in one
 * request, and the candidate's commits, together; then the files the tree says to read
 * (github/tree.ts, `choose`), in one GraphQL query. Three requests a repository.
 */

/** Texts read by files(), by alias; null for a path with no text. */
type Texts = Record<string, string | null>;

/**
 * The start of the commits read: COMMIT_WINDOW_YEARS before the last push, as an ISO time.
 * A last push on 1 March 2023 starts them on 1 March 2021.
 */
function since(pushedAt: number): string {
	const start = new Date(pushedAt);
	start.setUTCFullYear(start.getUTCFullYear() - COMMIT_WINDOW_YEARS);
	return start.toISOString();
}

/**
 * Their repository `owner/name`, read closely, with the commits of `author` (their node id,
 * GithubProfile.id) from the COMMIT_WINDOW_YEARS before its last push (`pushedAt`). Null when
 * it is gone or empty since it was listed. The tree and the commits are asked for together, then
 * the files chosen from the tree; a request GitHub's rate limit refuses fails the activity for
 * the workflow to wait out (clients/github.ts).
 */
export async function readGithubRepository({
	owner,
	name,
	author,
	pushedAt,
}: {
	owner: string;
	name: string;
	author: string;
	pushedAt: number;
}): Promise<RepositoryCode | null> {
	const [tree, history] = await Promise.all([
		rest(
			(github) =>
				github.rest.git.getTree({ owner, repo: name, tree_sha: "HEAD", recursive: "true" }),
			TreeDataSchema,
		),
		graphql(COMMITS, { owner, name, author, since: since(pushedAt) }, CommitsDataSchema),
	]);
	if (tree === null) return null;

	const chosen = choose(tree.files);
	const wanted = [chosen.readme, ...chosen.manifests, ...chosen.sources, ...chosen.tests].flatMap(
		(file) => (file === null ? [] : [file.path]),
	);
	const texts = await readFiles({ owner, name, paths: wanted });
	if (texts === null) return null;

	/** The text of a chosen file, cut at `limit`; null when it had none to read. */
	const text = (file: TreeFile, limit: number): FileText | null => {
		const found = texts[fileAlias(wanted.indexOf(file.path))];
		if (found === undefined || found === null) return null;
		return { path: file.path, text: cut(found, limit), bytes: file.bytes };
	};
	const all = (chosenFiles: readonly TreeFile[], limit: number): FileText[] =>
		chosenFiles.flatMap((file) => {
			const read = text(file, limit);
			return read === null ? [] : [read];
		});

	return {
		name,
		paths: listing(tree.files),
		facts: treeFacts(tree.files, tree.truncated),
		readme: chosen.readme === null ? null : text(chosen.readme, README_CHARACTERS),
		manifests: all(chosen.manifests, MANIFEST_CHARACTERS),
		sources: all(chosen.sources, SOURCE_CHARACTERS),
		tests: all(chosen.tests, TEST_CHARACTERS),
		commits: history.commits.map(cutBody),
		commitCount: history.count,
	};
}

/**
 * The texts of these files, by fileAlias of their index; none to read without a path. Null
 * when the repository is gone.
 */
async function readFiles({
	owner,
	name,
	paths,
}: {
	owner: string;
	name: string;
	paths: readonly string[];
}): Promise<Texts | null> {
	if (paths.length === 0) return {};
	return graphql(files(paths), { owner, name }, FilesDataSchema);
}

/** The commit, its body cut at COMMIT_BODY_CHARACTERS. */
export function cutBody(commit: Commit): Commit {
	if (commit.body === null) return commit;
	return { ...commit, body: cut(commit.body, COMMIT_BODY_CHARACTERS) };
}
