import { vi } from "vitest";
import { z } from "zod";

/**
 * GitHub's GraphQL API, stood in for in tests. It answers each query with the data the test
 * gives for the query's operation (`query Profile(…)` → `data.Profile`), and records each
 * request, parsed, so a test reads what was asked. Data may follow the request: a function of
 * the query's variables.
 *
 *   const requests = mockGithub({ Profile: { user: null } });
 *   await readGithubProfile("sara");
 *   requests.at(0)?.variables   // { login: "sara" }
 *
 * The data is GitHub's, as its schema shapes it, untyped: a test may give data in a shape we
 * do not read, to see it refused.
 *
 * A test that stands in for other services too answers GitHub's requests itself with
 * `githubResponse`, telling them apart with `isGithub`.
 */

/** A variable's value, as our queries declare them (queries.ts): a string, or a list of them. */
const VariableSchema = z.union([z.string(), z.array(z.string())]);

/** A request to GitHub's GraphQL API as the client sends it (clients/github.ts). */
export const GithubRequestSchema = z.strictObject({
	query: z.string(),
	variables: z.record(z.string(), VariableSchema),
});

export type GithubRequest = z.infer<typeof GithubRequestSchema>;

/** A request's variables: { login: "sara" }, { ids: ["R_1", "R_2"] }. */
export type GithubVariables = GithubRequest["variables"];

/**
 * Data for each operation, by its name: { Profile: { user: … } }; or, for data that follows
 * the request, a function of its variables: { Readmes: (variables) => … }.
 */
export type GithubData = Record<string, unknown>;

/** Whether a request goes to GitHub's GraphQL API. */
export function isGithub(url: string): boolean {
	return url === "https://api.github.com/graphql";
}

/** The operation a query names: "Profile" for `query Profile($login: String!) { … }`. */
function operation(query: string): string {
	const name = /^\s*query\s+(\w+)/u.exec(query)?.at(1);
	if (name === undefined) throw new Error(`The query names no operation: ${query.slice(0, 80)}`);
	return name;
}

/**
 * GitHub's response to a request's body, and the request parsed: the operation's data, or a
 * failure of the test for an operation it gave no data for.
 */
export function githubResponse(
	body: unknown,
	data: GithubData,
): { request: GithubRequest; response: Response } {
	const request = GithubRequestSchema.parse(body);
	const name = operation(request.query);
	if (!Object.hasOwn(data, name)) throw new Error(`No data for GitHub's ${name} query`);
	const given = data[name];
	const answer = typeof given === "function" ? given(request.variables) : given;
	return { request, response: Response.json({ data: answer }) };
}

/**
 * REST answers by path, without the query string: { "/repos/sara/ledger/git/trees/HEAD": {…} }.
 * A body is answered with 200; a Response as it is, for a status such as 404.
 */
export type GithubRest = Record<string, unknown>;

const REST = "https://api.github.com/";

/** The answer to a REST request, by its path; a path the test gave nothing for fails it. */
function restResponse(url: string, rest: GithubRest): Response {
	const path = new URL(url).pathname;
	if (!Object.hasOwn(rest, path)) throw new Error(`No answer for GitHub's ${path}`);
	const given = rest[path];
	if (given instanceof Response) return given;
	return Response.json(given);
}

/**
 * Stands in for GitHub on `fetch`: GraphQL as `data` says (see `githubResponse`), and the REST
 * API as `rest` says; any other request fails the test. Returns the GraphQL requests GitHub
 * got, parsed, which fill as they come. Undo it with vi.restoreAllMocks().
 */
export function mockGithub(data: GithubData, rest: GithubRest = {}): GithubRequest[] {
	const requests: GithubRequest[] = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const url = String(input);
		if (isGithub(url)) {
			const { request, response } = githubResponse(JSON.parse(String(init?.body)), data);
			requests.push(request);
			return response;
		}
		if (url.startsWith(REST)) return restResponse(url, rest);
		throw new Error(`Unexpected request to ${url}`);
	});
	return requests;
}
