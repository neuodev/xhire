import { Octokit } from "@octokit/rest";
import { ApplicationFailure } from "@temporalio/activity";
import { github } from "@xhire/api";
import { type AnyQuery, type Reads, safe, type VariablesOf } from "@xhire/common";
import { z } from "zod";

import { failure } from "@/clients/failure";
import { config } from "@/config";
import { GITHUB_RATE_LIMITED, retryAt } from "@/github/limits";

/**
 * GitHub's GraphQL and REST APIs, through Octokit, GitHub's own SDK. Screening reads public data
 * only, but the contribution calendar and the search are only in GraphQL, which answers no
 * request without a token. One query must stay small: GitHub gives up on a query after 10
 * seconds and answers 502.
 */

/**
 * A GraphQL answer: the data, and an error for each field that failed (with its path, location
 * and extensions, which we do not read). A query that failed whole, such as one GitHub gave up
 * on after 10 seconds, answers errors and no data; one that failed nowhere leaves `errors` out,
 * read as none. z.object, not strict: GitHub adds fields to its errors without notice.
 */
const GraphqlAnswerSchema = z.object({
	data: z.unknown().optional(),
	errors: z.array(z.object({ type: z.string().optional(), message: z.string() })).default([]),
});

/**
 * The types of error that only null a field, the rest of the data whole, for the caller's schema
 * to read as nothing there:
 *   NOT_FOUND  a field that names nothing, such as a user that does not exist, or the name of an
 *              organisation;
 *   FORBIDDEN  an item our token may not see, such as a pull request to a repository whose
 *              organisation forbids fine-grained tokens that last over 366 days, or enforces SAML.
 *              The search still answers its other items, and counts this one.
 */
const NULLED_FIELD_TYPES: ReadonlySet<string> = new Set(["NOT_FOUND", "FORBIDDEN"]);

/**
 * The type of error of a query GraphQL's hourly points ran out for. GraphQL answers it with 200,
 * not 403, and the reset in the headers, as REST does.
 */
const RATE_LIMITED_TYPE = "RATE_LIMITED";

/**
 * Statuses of a REST request for something that is not there: 404 for a repository gone, 409
 * for one that is empty, with no tree to read.
 */
const MISSING_STATUSES: ReadonlySet<number> = new Set([404, 409]);

/** A response's headers, as Octokit gives them: lower-case names. */
type OctokitHeaders = Record<string, unknown>;

/**
 * Runs the query with its variables, and parses its data with `schema`, which must read
 * exactly what the query answers (Reads). A field GitHub answered null alongside the rest of the
 * data (NULLED_FIELD_TYPES) stays null, for the schema to read; any other error in the answer is
 * thrown, and Temporal tries again. Data the schema cannot parse fails without retry: it is the same
 * on every attempt, so it needs a fix, not another run.
 *   queryGithub(PROFILE, { login: "galal" }, ProfileDataSchema) → Galal's profile, or null
 */
export async function queryGithub<Q extends AnyQuery, S extends z.ZodType>(
	query: Q,
	variables: VariablesOf<Q>,
	schema: S & Reads<S, Q>,
): Promise<z.output<S>> {
	/** The request, through Octokit: an HTTP error (a bad token, a rate limit) throws here. */
	const sent = await safe(() =>
		createOctokit().request("POST /graphql", { query: query.print(), variables }),
	);
	if (sent.errored()) throw buildRequestFailure(sent.error());

	/** GitHub's answer: GraphQL's points running out is a rate limit, for the workflow to wait out. */
	const response = sent.unwrap();
	const answer = GraphqlAnswerSchema.parse(response.data);
	if (answer.errors.some((error) => error.type === RATE_LIMITED_TYPE))
		throw buildRateLimitFailure({ headers: response.headers, message: "GraphQL's points ran out" });

	/** Any error that did not just null a field of data GitHub still answered fails the attempt. */
	const failures = answer.errors.filter(
		(error) => !isNulledField({ type: error.type, data: answer.data }),
	);
	if (failures.length > 0) throw new Error(describeGraphqlErrors(failures));

	return parseAnswer(schema, answer.data, query.name);
}

/**
 * Runs a call to GitHub's REST API through Octokit, for what GraphQL does not answer in one
 * request, such as a repository's whole tree, and parses its data with `schema`:
 *   callGitHubRestApi((octokit) => octokit.rest.git.getTree({ owner, repo, tree_sha: "HEAD", recursive: "true" }), TreeSchema)
 * Null when what it asks for is not there (MISSING_STATUSES); any other HTTP error, or data the
 * schema cannot parse, fails as GraphQL's does.
 */
export async function callGitHubRestApi<S extends z.ZodType>(
	call: (octokit: Octokit) => Promise<{ data: unknown }>,
	schema: S,
): Promise<z.output<S> | null> {
	/** The call: what is not there answers null, any other HTTP error throws as GraphQL's does. */
	const sent = await safe(() => call(createOctokit()));
	if (sent.errored()) {
		const httpError = github.readHttpError(sent.error());
		if (httpError !== null && MISSING_STATUSES.has(httpError.status)) return null;
		throw buildRequestFailure(sent.error());
	}

	return parseAnswer(schema, sent.unwrap().data, "a REST request");
}

/**
 * Whether an error only nulled a field (NULLED_FIELD_TYPES) of an answer that still has data;
 * with no data, the query failed whole, whatever its type:
 *   FORBIDDEN, data { search: { nodes: [null, {…}] } } → true
 *   FORBIDDEN, no data                                 → false
 *   no type (GitHub gave up), any data                 → false
 */
function isNulledField({ type, data }: { type: string | undefined; data: unknown }): boolean {
	if (type === undefined || data === undefined || data === null) return false;
	return NULLED_FIELD_TYPES.has(type);
}

/**
 * The failed attempt's message, each of GitHub's messages said once: a search answers the same
 * error for every item it could not return, and Temporal cuts a failure past its size limit, so
 * 17 repeats of one organisation's error reached the workflow as "Failure exceeds size limit":
 *   ["A", "A", "B"] → "GitHub's GraphQL failed: A; B"
 */
function describeGraphqlErrors(errors: readonly { message: string }[]): string {
	const messages = new Set(errors.map((error) => error.message));
	return `GitHub's GraphQL failed: ${[...messages].join("; ")}`;
}

/**
 * GitHub's data parsed with `schema`, or a failure without retry naming the request it answered:
 * data in a shape we do not read is the same on every attempt, so it needs a fix, not another run.
 *   parseAnswer(ViewerSchema, { user: { name: "Galal" } }, "Viewer")
 *   → GithubPayloadChanged: "GitHub's answer to Viewer came in a shape we do not read: …"
 */
function parseAnswer<S extends z.ZodType>(schema: S, data: unknown, request: string): z.output<S> {
	const parsed = schema.safeParse(data);
	if (!parsed.success)
		throw ApplicationFailure.nonRetryable(
			`GitHub's answer to ${request} came in a shape we do not read: ${parsed.error.message}`,
			"GithubPayloadChanged",
		);
	return parsed.data;
}

/** A new Octokit, signed with our token. */
function createOctokit(): Octokit {
	return new Octokit({ auth: config.github().token });
}

/**
 * The error the activity throws for a request that failed. GitHub's rate limit
 * (github.isRateLimited) fails at once with GithubRateLimited, which the workflow waits out
 * (github/limits.ts), rather than being sent again blindly by the activity's retry policy; any
 * other HTTP error fails too (failure in clients/failure.ts). An error that is not Octokit's is
 * thrown as it is:
 *   403, x-ratelimit-remaining "0" → GithubRateLimited, until the reset
 *   401 "Bad credentials"          → GithubRequestRejected
 *   a network error                → the error itself, for Temporal to retry
 */
function buildRequestFailure(error: Error): Error {
	/** Octokit's HTTP error, read: an error of any other kind passes as it is. */
	const httpError = github.readHttpError(error);
	if (httpError === null) return error;
	if (github.isRateLimited(httpError))
		return buildRateLimitFailure({
			headers: httpError.response.headers,
			message: httpError.message,
		});
	return failure({
		service: "GitHub",
		type: "GithubRequestRejected",
		status: httpError.status,
		detail: httpError.message,
	});
}

/**
 * The failure a rate-limited request ends the activity in: no retry of its own, and when GitHub
 * may be asked again as its detail (github/limits.ts, `retryAt`), for the workflow to wait out:
 *   X-RateLimit-Reset 1800000000 → "GitHub's rate limit was reached, until 2027-01-15T08:00:01.000Z: …"
 */
function buildRateLimitFailure({
	headers,
	message,
}: {
	headers: OctokitHeaders;
	message: string;
}): Error {
	const until = retryAt(headers, Date.now());
	return ApplicationFailure.nonRetryable(
		`GitHub's rate limit was reached, until ${new Date(until).toISOString()}: ${message}`,
		GITHUB_RATE_LIMITED,
		until,
	);
}
