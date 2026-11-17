import { github } from "@xhire/api";
import { GITHUB_REPOSITORY, MAX_REPOSITORY_MB } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The repository a candidate submits for their assessment, checked before it is accepted: a
 * public GitHub repository we can read, no larger than we archive. GitHub is read through our
 * client (@xhire/api's github) with our token, 5,000 requests an hour, so a limit reached asks
 * for a retry.
 */

/** MAX_REPOSITORY_MB in KB, as GitHub's `size` counts it: 200 × 1024 = 204,800. */
const MAX_REPOSITORY_KB = MAX_REPOSITORY_MB * 1024;

/**
 * Why a repository is refused: not a repository's address ("invalid"), none we can read
 * ("not-found", private ones included), larger than MAX_REPOSITORY_KB ("too-large"), or GitHub
 * limiting our requests for now ("limited").
 */
export type RepositoryProblem = "invalid" | "not-found" | "too-large" | "limited";

/** GITHUB_TOKEN, from the environment: a GitHub token that reads public repositories. */
const TokenSchema = z.string().min(1);

/**
 * Why GitHub's repository at `url` is refused; null when it is accepted:
 *   "https://github.com/galal/rate-limiter", public, 1,700 KB → null
 *   "https://github.com/galal/rate-limiter", 300 MB → "too-large"
 *   "github.com/galal/rate-limiter" → "invalid"
 * Any other answer from GitHub throws.
 */
export async function checkRepository(url: string): Promise<RepositoryProblem | null> {
	/** The address's owner and name: https://github.com/galal/rate-limiter → galal, rate-limiter. */
	const [, owner, repo] = GITHUB_REPOSITORY.exec(url) ?? [];
	if (owner === undefined || repo === undefined) return "invalid";
	const token = TokenSchema.parse(process.env.GITHUB_TOKEN);
	const answer = await github.readRepository({ owner, repo, token });
	if (answer.kind === "limited") return "limited";
	if (answer.kind === "missing" || answer.private) return "not-found";
	if (answer.size > MAX_REPOSITORY_KB) return "too-large";
	return null;
}
