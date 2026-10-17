import { ApplicationFailure } from "@temporalio/activity";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { graphql } from "@/clients/github";

const QUERY = "query Viewer($login: String!) { user(login: $login) { login } }";

/** Answers the next request, and returns the mock to inspect it. */
function respond(status: number, body: unknown, headers: Record<string, string> = {}) {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body, { status, headers }));
}

beforeEach(() => {
	vi.stubEnv("GITHUB_TOKEN", "github-token");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("graphql", () => {
	it("sends the query and its variables with the token, and returns the data", async () => {
		const fetch = respond(200, { data: { user: { login: "sara" } } });

		expect(await graphql(QUERY, { login: "sara" })).toEqual({ user: { login: "sara" } });
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.github.com/graphql");
		expect(init).toMatchObject({ method: "POST" });
		expect(JSON.stringify(init?.headers)).toMatch(/github-token/);
		expect(JSON.parse(String(init?.body))).toEqual({ query: QUERY, variables: { login: "sara" } });
	});

	it("answers a login that names no user with its field null, for the caller to decide", async () => {
		respond(200, {
			data: { user: null },
			errors: [
				{
					type: "NOT_FOUND",
					path: ["user"],
					locations: [{ line: 1, column: 3 }],
					message: "Could not resolve to a User with the login of 'github'.",
				},
			],
		});

		expect(await graphql(QUERY, { login: "github" })).toEqual({ user: null });
	});

	it("lets Temporal retry any other error in the answer, such as GitHub timing out", async () => {
		respond(200, {
			data: null,
			errors: [{ message: "Something went wrong while executing your query." }],
		});

		const error = await graphql(QUERY, { login: "sara" }).catch((e) => e);

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			message: expect.stringMatching(/GitHub's GraphQL failed: Something went wrong/),
		});
	});

	it("gives up at once on a request GitHub refuses, such as a bad token", async () => {
		respond(401, { message: "Bad credentials" });

		const error = await graphql(QUERY, { login: "sara" }).catch((e) => e);

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "GithubRequestRejected" });
	});

	it("lets Temporal retry a rate limit, though GitHub answers it with 403", async () => {
		respond(403, { message: "API rate limit exceeded" }, { "x-ratelimit-remaining": "0" });

		const error = await graphql(QUERY, { login: "sara" }).catch((e) => e);

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			message: expect.stringMatching(/GitHub's rate limit was reached/),
		});
	});

	it("lets Temporal retry a passing failure, such as a query GitHub gave up on", async () => {
		respond(502, { message: "Bad Gateway" });

		const error = await graphql(QUERY, { login: "sara" }).catch((e) => e);

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ message: expect.stringMatching(/GitHub answered HTTP 502/) });
	});
});
