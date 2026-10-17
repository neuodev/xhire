import { Octokit } from "@octokit/rest";
import { safeAsync } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";

/**
 * GitHub's GraphQL API, through Octokit, GitHub's own SDK. Screening reads public data only,
 * but the contribution calendar and the search are only in GraphQL, which answers no request
 * without a token. One query must stay small: GitHub gives up on a query after 10 seconds and
 * answers 502.
 */

/**
 * Octokit's RequestError, thrown for a response that is not 2xx. @octokit/rest does not export
 * the class, so it is read by its shape; z.object, as the error carries more than we read.
 */
const RequestErrorSchema = z.object({
	status: z.number(),
	response: z.object({ headers: z.record(z.string(), z.unknown()) }).optional(),
});

/**
 * A GraphQL answer: the data, and an error for each field that failed (with its path and
 * location, which we do not read).
 */
const AnswerSchema = z.object({
	data: z.unknown(),
	errors: z.array(z.object({ type: z.string().optional(), message: z.string() })).optional(),
});

/**
 * The error of a field that names nothing, such as a user that does not exist, or the name of
 * an organisation: the field is null, and the caller decides what that means.
 */
const NOT_FOUND = "NOT_FOUND";

/**
 * Runs the query and returns its data, unparsed: each caller parses it against the shape it
 * asked for. A field that names nothing comes back null; any other error in the answer is
 * thrown, and Temporal tries again.
 */
export async function graphql(query: string, variables: Record<string, string>): Promise<unknown> {
	const { token } = config.github();
	const octokit = new Octokit({ auth: token });
	const result = await safeAsync(() => octokit.request("POST /graphql", { query, variables }));
	if (result.errored()) throw rejected(result.error());

	const { data, errors = [] } = AnswerSchema.parse(result.unwrap().data);
	const failed = errors.filter(({ type }) => type !== NOT_FOUND);
	if (failed.length > 0)
		throw new Error(`GitHub's GraphQL failed: ${failed.map(({ message }) => message).join("; ")}`);
	return data;
}

/**
 * The error the activity throws for a request GitHub refused. A rate limit answers 403 or 429
 * with Retry-After, or with no requests left: it passes, so it stays retryable, unlike any other
 * 403 (failure in clients/failure.ts). An error without a status (the network) is thrown as it
 * is.
 */
function rejected(error: Error): Error {
	const parsed = RequestErrorSchema.safeParse(error);
	if (!parsed.success) return error;
	const { status, response } = parsed.data;
	if (limited(response?.headers))
		return new Error(`GitHub's rate limit was reached: ${error.message}`);
	return failure({
		service: "GitHub",
		type: "GithubRequestRejected",
		status,
		detail: error.message,
	});
}

/** Whether GitHub's headers say the request was rate limited. */
function limited(headers: Record<string, unknown> | undefined): boolean {
	if (headers === undefined) return false;
	return headers["retry-after"] !== undefined || headers["x-ratelimit-remaining"] === "0";
}
