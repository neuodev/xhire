import { GITHUB_REPOSITORY, normalizeUrl } from "@xhire/db/schemas";
import { z } from "zod";

/**
 * The assessment's submission as the candidate types it, checked as they submit, before anything
 * reaches the server; what only GitHub can tell (a repository private, missing or too large) the
 * server checks after (server/repository.ts).
 */

/**
 * What can be wrong with the repository, as the key of its message
 * (application.assessment.submission.errors.*): typed wrong here, or refused by the server.
 */
export const SUBMISSION_ERRORS = [
	"required",
	"invalid",
	"notFound",
	"tooLarge",
	"limited",
	"failed",
] as const;

/** See SUBMISSION_ERRORS. */
export type SubmissionError = (typeof SUBMISSION_ERRORS)[number];

/** A refinement's message, as the key of its error. */
const error = (key: SubmissionError) => ({ message: key });

/**
 * A repository's link without the ending GitHub's pages and clone button add, as the server reads
 * it (server/assessments/submissions.ts):
 *   "https://github.com/galal/rate-limiter.git/" → "https://github.com/galal/rate-limiter"
 */
function dropEnding(url: string): string {
	return url.replace(/(\.git)?\/?$/, "");
}

/**
 * The repository's link, read as an https address the way people paste it and without GitHub's
 * ending, then checked against GitHub's repository address (GITHUB_REPOSITORY):
 *   "https://github.com/galal/rate-limiter"      → as it is
 *   " github.com/galal/rate-limiter.git/ "       → "https://github.com/galal/rate-limiter"
 *   ""                                           → "required"
 *   "https://github.com/galal"                   → "invalid"
 */
export const SubmissionSchema = z.strictObject({
	repository: z
		.string()
		.transform((typed) => dropEnding(normalizeUrl(typed)))
		.pipe(z.string().min(1, error("required")).regex(GITHUB_REPOSITORY, error("invalid"))),
});
