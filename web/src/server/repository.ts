import { GITHUB_REPOSITORY, MAX_REPOSITORY_MB } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The repository a candidate submits for their assessment, checked before it is accepted: a
 * public GitHub repository we can read, no larger than we archive. GitHub's API is read
 * unauthenticated, 60 requests an hour from our address, so a limit reached asks for a retry.
 */

/** MAX_REPOSITORY_MB in KB, as GitHub's `size` counts it: 200 × 1024 = 204,800. */
const MAX_REPOSITORY_KB = MAX_REPOSITORY_MB * 1024;

/**
 * Why a repository is refused: not a repository's address ("invalid"), none we can read
 * ("notFound", private ones included), larger than MAX_REPOSITORY_KB ("tooLarge"), or GitHub
 * limiting our requests for now ("limited").
 */
export type RepositoryProblem = "invalid" | "notFound" | "tooLarge" | "limited";

/** GitHub's repositories, read as https://api.github.com/repos/galal/rate-limiter. */
const API = "https://api.github.com/repos";

/** GitHub's statuses for a repository we cannot read: none there, or blocked by a takedown. */
const UNREADABLE = [403, 404];

/** What we read of a repository: whether it is private, and its size in KB. */
const RepositorySchema = z.looseObject({ private: z.boolean(), size: z.int() });

/**
 * Why GitHub's repository at `url` is refused; null when it is accepted:
 *   "https://github.com/galal/rate-limiter", public, 1,700 KB → null
 *   "https://github.com/galal/rate-limiter", 300 MB → "tooLarge"
 *   "github.com/galal/rate-limiter" → "invalid"
 * Any other answer from GitHub throws.
 */
export async function checkRepository(url: string): Promise<RepositoryProblem | null> {
	if (!GITHUB_REPOSITORY.test(url)) return "invalid";
	const response = await fetch(`${API}${new URL(url).pathname}`, {
		headers: { accept: "application/vnd.github+json", "user-agent": "xhire" },
	});
	if (isLimited(response)) return "limited";
	if (UNREADABLE.includes(response.status)) return "notFound";
	if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${url}`);
	const repository = RepositorySchema.parse(await response.json());
	if (repository.private) return "notFound";
	if (repository.size > MAX_REPOSITORY_KB) return "tooLarge";
	return null;
}

/** Whether GitHub refused the request over its rate limit: a 429, or a 403 with none left. */
function isLimited({ status, headers }: Response): boolean {
	return status === 429 || (status === 403 && headers.get("x-ratelimit-remaining") === "0");
}
