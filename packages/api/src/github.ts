import { Octokit } from "@octokit/rest";

import { send } from "@/http";

/**
 * Public GitHub repositories' files, with no login: a branch's file list over GitHub's REST API,
 * which allows 60 such requests an hour per IP address, and each file's text from
 * raw.githubusercontent.com, which is not rate limited that way.
 *
 *   const doocs = { owner: "doocs", repo: "leetcode", branch: "main" };
 *   const paths = await github.files(doocs);
 *   const readme = await github.file({ ...doocs, path: "README_EN.md" });
 */

/** A branch of a public repository. */
type Branch = {
	/** e.g. `doocs`. */
	owner: string;
	/** e.g. `leetcode`. */
	repo: string;
	/** e.g. `main`. */
	branch: string;
};

/** A file on a branch. */
type File = Branch & {
	/** From the repository's root, e.g. `solution/0200-0299/0252.Meeting Rooms/README_EN.md`. */
	path: string;
};

/** The path with each segment escaped and its slashes kept: `a b/c#d.md` is `a%20b/c%23d.md`. */
function escaped(path: string): string {
	return path.split("/").map(encodeURIComponent).join("/");
}

/** Where the file's raw text is served, e.g. to resolve the relative links it holds against. */
export function rawUrl({ owner, repo, branch, path }: File): string {
	return `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${escaped(path)}`;
}

/** The page github.com shows the file or folder on, e.g. to credit it. */
export function pageUrl({ owner, repo, branch, path }: File): string {
	return `https://github.com/${owner}/${repo}/blob/${branch}/${escaped(path)}`;
}

/**
 * Every file on the branch, by its path from the root; folders (`tree`) and submodules
 * (`commit`) are left out. Throws when GitHub refuses, or cuts the listing short (100,000 entries).
 */
export async function files({ owner, repo, branch }: Branch): Promise<string[]> {
	const { data } = await new Octokit().rest.git.getTree({
		owner,
		repo,
		tree_sha: branch,
		recursive: "true",
	});
	if (data.truncated)
		throw new Error(`${owner}/${repo}@${branch} has too many files for one listing`);
	return data.tree.filter(({ type }) => type === "blob").map(({ path }) => path);
}

/** The file's text. */
export async function file(location: File): Promise<string> {
	const { body } = await send({ service: "GitHub", url: rawUrl(location), init: {} });
	return body;
}
