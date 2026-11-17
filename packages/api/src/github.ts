import { Octokit } from "@octokit/rest";
import { safe } from "@xhire/common";
import { z } from "zod";

import { send } from "@/http";

/**
 * Public GitHub repositories, over GitHub's REST API: a branch's file list with no login, which
 * GitHub allows 60 times an hour per IP address, and each file's text from
 * raw.githubusercontent.com, which is not rate limited that way; and a repository's details with
 * our token, which GitHub allows 5,000 times an hour. How an HTTP error reads (readHttpError,
 * isRateLimited) is shared with the engine's client (engine/src/clients/github.ts).
 *
 *   const doocs = { owner: "doocs", repo: "leetcode", branch: "main" };
 *   const paths = await github.listFiles(doocs);
 *   const readme = await github.readFile({ ...doocs, path: "README_EN.md" });
 *   const answer = await github.readRepository({ owner: "galal", repo: "rate-limiter", token });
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

/** The path with each segment escaped and its slashes kept: `a b/c#d.md` → `a%20b/c%23d.md`. */
function escapePath(path: string): string {
	return path.split("/").map(encodeURIComponent).join("/");
}

/**
 * Where the file's raw text is served, e.g. to resolve the relative links it holds against:
 *   doocs/leetcode@main, `a b/c.png` → https://raw.githubusercontent.com/doocs/leetcode/main/a%20b/c.png
 */
export function buildRawUrl(file: File): string {
	return `https://raw.githubusercontent.com/${file.owner}/${file.repo}/${file.branch}/${escapePath(file.path)}`;
}

/**
 * The page github.com shows the file or folder on, e.g. to credit it:
 *   doocs/leetcode@main, `solution` → https://github.com/doocs/leetcode/blob/main/solution
 */
export function buildPageUrl(file: File): string {
	return `https://github.com/${file.owner}/${file.repo}/blob/${file.branch}/${escapePath(file.path)}`;
}

/**
 * Every file on the branch, by its path from the root; folders (`tree`) and submodules
 * (`commit`) are left out. Throws on an HTTP error, or when GitHub cuts the listing short (100,000 entries).
 */
export async function listFiles(branch: Branch): Promise<string[]> {
	/** The branch's whole tree, in one request: GitHub cuts it short past 100,000 entries. */
	const tree = await new Octokit().rest.git.getTree({
		owner: branch.owner,
		repo: branch.repo,
		tree_sha: branch.branch,
		recursive: "true",
	});
	if (tree.data.truncated)
		throw new Error(
			`${branch.owner}/${branch.repo}@${branch.branch} has too many files for one listing`,
		);

	return tree.data.tree.filter((entry) => entry.type === "blob").map((entry) => entry.path);
}

/** The file's text, from raw.githubusercontent.com: `# Meeting Rooms` for a README holding it. */
export async function readFile(file: File): Promise<string> {
	const response = await send({ service: "GitHub", url: buildRawUrl(file), init: {} });
	return response.body;
}

/**
 * An HTTP error from GitHub, as Octokit throws it (its RequestError, which @octokit/rest does not
 * export, so it is read by its shape): the status, the message, and the response's headers, with
 * lower-case names. A request that got no response (an abort, the network) has none, and 500.
 * z.object, not strict: the error carries more (the request, its name, its stack).
 */
const HttpErrorSchema = z.object({
	status: z.number(),
	message: z.string(),
	response: z.object({ headers: z.record(z.string(), z.unknown()) }).optional(),
});

/** An HTTP error from GitHub: its status, its message, and the response's headers when it had one. */
export type HttpError = z.infer<typeof HttpErrorSchema>;

/** An HTTP error GitHub sent a response with, whose headers say when it may be asked again. */
export type HttpErrorWithHeaders = HttpError & { response: NonNullable<HttpError["response"]> };

/**
 * The HTTP error in an error Octokit threw; null for any other error:
 *   Octokit's 404 → { status: 404, message: "Not Found", response: { headers: {…} } }
 *   new Error("not GitHub's") → null
 */
export function readHttpError(error: unknown): HttpError | null {
	const parsed = HttpErrorSchema.safeParse(error);
	if (!parsed.success) return null;
	return parsed.data;
}

/** The statuses GitHub answers a rate-limited request with. */
const LIMITED_STATUSES: ReadonlySet<number> = new Set([403, 429]);

/**
 * Whether the HTTP error is GitHub's rate limit: a 403 or 429 with Retry-After, or with no
 * request left, or saying so (a secondary limit may come with neither header):
 *   403, x-ratelimit-remaining "0"                  → true
 *   429, retry-after "30"                           → true
 *   403, "You have exceeded a secondary rate limit" → true
 *   403, "Resource not accessible"                  → false
 *   no response (an abort)                          → false
 */
export function isRateLimited(error: HttpError): error is HttpErrorWithHeaders {
	const headers = error.response?.headers;
	if (headers === undefined || !LIMITED_STATUSES.has(error.status)) return false;
	if (headers["retry-after"] !== undefined || headers["x-ratelimit-remaining"] === "0") return true;
	return /rate limit/iu.test(error.message);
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
const UNREADABLE_STATUSES: ReadonlySet<number> = new Set([403, 404]);

/**
 * A repository's details, read with our token (`token`, a GitHub token that reads public
 * repositories):
 *   galal/rate-limiter, public, 1.7 MB → { kind: "found", private: false, size: 1700 }
 *   galal/gone → { kind: "missing" }
 * Any other HTTP error throws.
 */
export async function readRepository({
	owner,
	repo,
	token,
}: Repository & { token: string }): Promise<RepositoryAnswer> {
	/** The repository as GitHub answers it, with our token. */
	const sent = await safe(() => new Octokit({ auth: token }).rest.repos.get({ owner, repo }));
	if (!sent.errored()) {
		const found = sent.unwrap().data;
		return { kind: "found", private: found.private, size: found.size };
	}

	/** An HTTP error: the rate limit, or a repository we cannot read; anything else throws. */
	const httpError = readHttpError(sent.error());
	if (httpError !== null && isRateLimited(httpError)) return { kind: "limited" };
	if (httpError !== null && UNREADABLE_STATUSES.has(httpError.status)) return { kind: "missing" };
	throw sent.error();
}
