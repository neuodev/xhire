import { Octokit } from "@octokit/rest";
import { ApplicationFailure } from "@temporalio/activity";
import { type AnyQuery, type ResultOf, safeAsync, type VariablesOf } from "@xhire/common";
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
 * Whether a zod schema reads exactly what a query answers: its input and the query's answer
 * (ResultOf) each assignable to the other. unknown when so; otherwise an object naming the
 * answer, which no schema is, so the call does not compile. A schema that drifts from its
 * query (a field selected but not read, or read but not selected, or null where the schema
 * says it never is) fails here, not on GitHub's answer.
 */
type Reads<S extends z.ZodType, Q extends AnyQuery> = [ResultOf<Q>] extends [z.input<S>]
	? [z.input<S>] extends [ResultOf<Q>]
		? unknown
		: { "the schema does not read all the query answers": ResultOf<Q> }
	: { "the schema reads what the query does not answer, or not as it answers it": ResultOf<Q> };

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

	const { data, errors = [] } = AnswerSchema.parse(result.unwrap().data);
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
		const error = result.error();
		const parsed = RequestErrorSchema.safeParse(error);
		if (parsed.success && MISSING_STATUSES.has(parsed.data.status)) return null;
		throw rejected(error);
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
