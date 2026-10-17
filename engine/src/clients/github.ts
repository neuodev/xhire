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
 * Whether a zod schema reads exactly what a query answers: its input and the query's answer
 * (ResultOf) each assignable to the other. unknown when so; otherwise an object naming the
 * answer, which no schema is, so the call does not compile. A schema that drifts from its
 * query (a field selected but not read, or read but not selected, or null where the schema
 * says it never is) fails here, not on GitHub's answer.
 */
type Reads<S extends z.ZodType, Q extends AnyQuery> = [ResultOf<Q>] extends [z.input<S>]
	? [z.input<S>] extends [ResultOf<Q>]
		? unknown
		: { "the schema reads more than the query answers": ResultOf<Q> }
	: { "the schema does not read all the query answers": ResultOf<Q> };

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
	const { token } = config.github();
	const octokit = new Octokit({ auth: token });
	const result = await safeAsync(() =>
		octokit.request("POST /graphql", { query: query.print(), variables }),
	);
	if (result.errored()) throw rejected(result.error());

	const { data, errors = [] } = AnswerSchema.parse(result.unwrap().data);
	const failed = errors.filter(({ type }) => type !== NOT_FOUND);
	if (failed.length > 0)
		throw new Error(`GitHub's GraphQL failed: ${failed.map(({ message }) => message).join("; ")}`);

	const parsed = schema.safeParse(data);
	if (!parsed.success)
		throw ApplicationFailure.nonRetryable(
			`GitHub's answer to ${query.name} came in a shape we do not read: ${parsed.error.message}`,
			"GithubPayloadChanged",
		);
	return parsed.data;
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
