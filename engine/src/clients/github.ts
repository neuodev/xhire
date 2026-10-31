import { Octokit } from "@octokit/rest";
import { ApplicationFailure } from "@temporalio/activity";
import { github } from "@xhire/api";
import { type AnyQuery, type Reads, safeAsync, type VariablesOf } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";
import { GITHUB_RATE_LIMITED, retryAt } from "@/github/limits";

/**
 * GitHub's GraphQL API, through Octokit, GitHub's own SDK. Screening reads public data only,
 * but the contribution calendar and the search are only in GraphQL, which answers no request
 * without a token. One query must stay small: GitHub gives up on a query after 10 seconds and
 * answers 502.
 */

/**
 * A GraphQL answer: the data, and an error for each field that failed (with its path and
 * location, which we do not read). A query that failed whole, such as one GitHub gave up on
 * after 10 seconds, answers errors and no data.
 */
const AnswerSchema = z.object({
	data: z.unknown().optional(),
	errors: z.array(z.object({ type: z.string().optional(), message: z.string() })).optional(),
});

/**
 * The error of a field that names nothing, such as a user that does not exist, or the name of
 * an organisation: the field is null, and the caller decides what that means.
 */
const NOT_FOUND = "NOT_FOUND";

/**
 * The error of a query GraphQL's hourly points ran out for. GraphQL answers it with 200, not 403,
 * and the reset in the headers, as REST does.
 */
const RATE_LIMITED = "RATE_LIMITED";

/** A response's headers, as Octokit gives them: lower-case names. */
type Headers = Record<string, unknown>;

/**
 * Runs the query with its variables, and parses its data with `schema`, which must read
 * exactly what the query answers (Reads). A field that names nothing comes back null; any other
 * error in the answer is thrown, and Temporal tries again. Data the schema refuses fails
 * without retry: it is the same on every attempt, so it needs a fix, not another run.
 */
export async function graphql<Q extends AnyQuery, S extends z.ZodType>(
	query: Q,
	variables: VariablesOf<Q>,
	schema: S & Reads<S, Q>,
): Promise<z.output<S>> {
	const result = await safeAsync(() =>
		octokit().request("POST /graphql", { query: query.print(), variables }),
	);
	if (result.errored()) throw rejected(result.error());

	const answer = result.unwrap();
	const { data, errors = [] } = AnswerSchema.parse(answer.data);
	if (errors.some(({ type }) => type === RATE_LIMITED))
		throw rateLimited({ headers: answer.headers, message: "GraphQL's points ran out" });
	const failed = errors.filter(({ type }) => type !== NOT_FOUND);
	if (failed.length > 0)
		throw new Error(`GitHub's GraphQL failed: ${failed.map(({ message }) => message).join("; ")}`);

	return read(schema, data, query.name);
}

/**
 * Statuses of a REST request for something that is not there: 404 for a repository gone, 409
 * for one that is empty, with no tree to read.
 */
const MISSING_STATUSES = new Set([404, 409]);

/**
 * Runs a call to GitHub's REST API through Octokit, for what GraphQL does not answer in one
 * request, such as a repository's whole tree, and parses its data with `schema`:
 *   rest((github) => github.rest.git.getTree({ owner, repo, tree_sha: "HEAD", recursive: "true" }), TreeSchema)
 * Null when what it asks for is not there (MISSING_STATUSES); a refused request, or data the
 * schema refuses, fails as GraphQL's does.
 */
export async function rest<S extends z.ZodType>(
	call: (github: Octokit) => Promise<{ data: unknown }>,
	schema: S,
): Promise<z.output<S> | null> {
	const result = await safeAsync(() => call(octokit()));
	if (result.errored()) {
		const refused = github.refusal(result.error());
		if (refused !== null && MISSING_STATUSES.has(refused.status)) return null;
		throw rejected(result.error());
	}
	const { data } = result.unwrap();
	return read(schema, data, "a REST request");
}

/**
 * GitHub's data parsed, or a failure without retry: data in a shape we do not read is the same
 * on every attempt, so it needs a fix, not another run.
 */
function read<S extends z.ZodType>(schema: S, data: unknown, what: string): z.output<S> {
	const parsed = schema.safeParse(data);
	if (!parsed.success)
		throw ApplicationFailure.nonRetryable(
			`GitHub's answer to ${what} came in a shape we do not read: ${parsed.error.message}`,
			"GithubPayloadChanged",
		);
	return parsed.data;
}

/** Octokit, with the token. */
function octokit(): Octokit {
	return new Octokit({ auth: config.github().token });
}

/**
 * The error the activity throws for a request GitHub refused. A rate limit (github.isRateLimited)
 * fails at once with GithubRateLimited, which the workflow waits out (github/limits.ts), rather
 * than being sent again blindly by the activity's retry policy; any other refusal fails too
 * (failure in clients/failure.ts). An error that is not Octokit's is thrown as it is.
 */
function rejected(error: Error): Error {
	const refused = github.refusal(error);
	if (refused === null) return error;
	if (github.isRateLimited(refused))
		return rateLimited({ headers: refused.response.headers, message: refused.message });
	return failure({
		service: "GitHub",
		type: "GithubRequestRejected",
		status: refused.status,
		detail: refused.message,
	});
}

/**
 * The failure a rate-limited request ends the activity in: no retry of its own, and when GitHub
 * may be asked again as its detail (github/limits.ts, `retryAt`), for the workflow to wait out.
 */
function rateLimited({ headers, message }: { headers: Headers; message: string }): Error {
	const until = retryAt(headers, Date.now());
	return ApplicationFailure.nonRetryable(
		`GitHub's rate limit was reached, until ${new Date(until).toISOString()}: ${message}`,
		GITHUB_RATE_LIMITED,
		until,
	);
}
