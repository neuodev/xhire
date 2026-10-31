import { Octokit } from "@octokit/rest";
import { safeAsync } from "@xhire/common";
import { z } from "zod";

import { send } from "@/http";

/**
 * Public GitHub repositories, over GitHub's REST API: a branch's file list with no login, which
 * GitHub allows 60 times an hour per IP address, and each file's text from
 * raw.githubusercontent.com, which is not rate limited that way; and a repository's details with
 * our token, which GitHub allows 5,000 times an hour. How a refused request reads (refusal,
 * isRateLimited) is shared with the engine's client (engine/src/clients/github.ts).
 *
 *   const doocs = { owner: "doocs", repo: "leetcode", branch: "main" };
 *   const paths = await github.files(doocs);
 *   const readme = await github.file({ ...doocs, path: "README_EN.md" });
 *   const answer = await github.repository({ owner: "galal", repo: "rate-limiter", token });
 */

/** A repository, by its owner and name. */
type Repository = {
	/** e.g. `doocs`. */
	owner: string;
	/** e.g. `leetcode`. */
	repo: string;
};

/** A branch of a public repository. */
type Branch = Repository & {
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

/**
 * A request GitHub refused, as Octokit throws it (its RequestError, which @octokit/rest does not
 * export, so it is read by its shape): the status, the message, and the response's headers, with
 * lower-case names. A request that got no response (an abort, the network) has none, and 500.
 */
const RefusalSchema = z.object({
	status: z.number(),
	message: z.string(),
	response: z.object({ headers: z.record(z.string(), z.unknown()) }).optional(),
});

export type Refusal = z.infer<typeof RefusalSchema>;

/** A refusal GitHub answered, whose headers say when it may be asked again. */
export type Answered = Refusal & { response: NonNullable<Refusal["response"]> };

/** The refusal in an error Octokit threw; null for any other error. */
export function refusal(error: unknown): Refusal | null {
	const parsed = RefusalSchema.safeParse(error);
	if (!parsed.success) return null;
	return parsed.data;
}

/** The statuses GitHub refuses a rate-limited request with. */
const LIMITED_STATUSES = new Set([403, 429]);

/**
 * Whether GitHub refused the request for its rate limit: a 403 or 429 with Retry-After, or with
 * no request left, or saying so (a secondary limit may come with neither header).
 */
export function isRateLimited(refused: Refusal): refused is Answered {
	const headers = refused.response?.headers;
	if (headers === undefined || !LIMITED_STATUSES.has(refused.status)) return false;
	if (headers["retry-after"] !== undefined || headers["x-ratelimit-remaining"] === "0") return true;
	return /rate limit/iu.test(refused.message);
}

/**
 * What GitHub says of a repository:
 *   found    it is there: whether it is private, and its size in KB (1,700 for 1.7 MB)
 *   missing  none we can read: not there (404), or blocked by a takedown (403)
 *   limited  our requests are over GitHub's rate limit for now (isRateLimited)
 */
export type RepositoryAnswer =
	| { kind: "found"; private: boolean; size: number }
	| { kind: "missing" }
	| { kind: "limited" };

/** The statuses of a repository we cannot read, once a rate limit is ruled out. */
const UNREADABLE = new Set([403, 404]);

/**
 * A repository's details, read with our token (`token`, a GitHub token that reads public
 * repositories):
 *   galal/rate-limiter, public, 1.7 MB → { kind: "found", private: false, size: 1700 }
 *   galal/gone → { kind: "missing" }
 * Any other refusal throws.
 */
export async function repository({
	owner,
	repo,
	token,
}: Repository & { token: string }): Promise<RepositoryAnswer> {
	const read = await safeAsync(() => new Octokit({ auth: token }).rest.repos.get({ owner, repo }));
	if (!read.errored()) {
		const found = read.unwrap().data;
		return { kind: "found", private: found.private, size: found.size };
	}
	const refused = refusal(read.error());
	if (refused !== null && isRateLimited(refused)) return { kind: "limited" };
	if (refused !== null && UNREADABLE.has(refused.status)) return { kind: "missing" };
	throw read.error();
}
