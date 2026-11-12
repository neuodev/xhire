import { ApplicationFailure } from "@temporalio/activity";
import { gql } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { GithubSchema } from "@/activities/github/graphql";
import { graphql, rest } from "@/clients/github";

const QUERY = gql
	.schema<GithubSchema>()
	.query("Viewer")
	.variable("login", "String!")
	.field("user", (user) => user.args({ login: gql.variable("login") }).select("login"));

/** What QUERY answers, read exactly. */
const ViewerSchema = z.strictObject({ user: z.strictObject({ login: z.string() }).nullable() });

/** When GitHub's limit resets, in seconds since the epoch, as X-RateLimit-Reset gives it. */
const RESET_S = 1_800_000_000;

/** The clock, in ms since the epoch, while a test fixes it. */
const NOW = Date.UTC(2026, 9, 20, 17, 0);

/** Runs QUERY for `login`; a failure is returned, to inspect. */
function run(login = "galal") {
	return graphql(QUERY, { login }, ViewerSchema).catch((error: unknown) => error);
}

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
	it("sends the query and its variables with the token, and returns the data parsed", async () => {
		const fetch = respond(200, { data: { user: { login: "galal" } } });

		expect(await graphql(QUERY, { login: "galal" }, ViewerSchema)).toEqual({
			user: { login: "galal" },
		});
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.github.com/graphql");
		expect(init).toMatchObject({ method: "POST" });
		expect(JSON.stringify(init?.headers)).toMatch(/github-token/);
		expect(JSON.parse(String(init?.body))).toEqual({
			query: QUERY.print(),
			variables: { login: "galal" },
		});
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

		expect(await run("github")).toEqual({ user: null });
	});

	it("gives up at once on data in a shape we do not read", async () => {
		respond(200, { data: { user: { name: "Galal" } } });

		const error = await run();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			nonRetryable: true,
			type: "GithubPayloadChanged",
			message: expect.stringMatching(/GitHub's answer to Viewer came in a shape we do not read/),
		});
	});

	it("lets Temporal retry any other error in the answer, such as GitHub timing out", async () => {
		respond(200, {
			data: null,
			errors: [{ message: "Something went wrong while executing your query." }],
		});

		const error = await run();

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			message: expect.stringMatching(/GitHub's GraphQL failed: Something went wrong/),
		});
	});

	it("lets Temporal retry a query GitHub gave up on whole, answering errors and no data", async () => {
		respond(200, { errors: [{ message: "Something went wrong while executing your query." }] });

		const error = await run();

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ message: expect.stringMatching(/GitHub's GraphQL failed/) });
	});

	it("gives up at once on a request GitHub refuses, such as a bad token", async () => {
		respond(401, { message: "Bad credentials" });

		const error = await run();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "GithubRequestRejected" });
	});

	it("stops at a rate limit, naming GitHub's reset for the workflow to wait out", async () => {
		respond(
			403,
			{ message: "API rate limit exceeded" },
			{ "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_S) },
		);

		const error = await run();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			nonRetryable: true,
			type: "GithubRateLimited",
			details: [RESET_S * 1000 + 1000],
		});
	});

	it("stops at a secondary limit, waiting what Retry-After says, or a minute", async () => {
		vi.spyOn(Date, "now").mockReturnValue(NOW);
		respond(429, { message: "Too many requests" }, { "retry-after": "30" });
		expect(await run()).toMatchObject({ type: "GithubRateLimited", details: [NOW + 30_000] });

		vi.mocked(globalThis.fetch).mockRestore();
		respond(403, { message: "You have exceeded a secondary rate limit" });
		expect(await run()).toMatchObject({ type: "GithubRateLimited", details: [NOW + 60_000] });
	});

	it("stops when GraphQL's points run out, which GitHub answers with 200", async () => {
		respond(
			200,
			{ data: null, errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }] },
			{ "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_S) },
		);

		expect(await run()).toMatchObject({
			type: "GithubRateLimited",
			details: [RESET_S * 1000 + 1000],
		});
	});

	it("refuses any other 403 for good, such as a token without access", async () => {
		respond(403, { message: "Resource not accessible by personal access token" });

		expect(await run()).toMatchObject({ nonRetryable: true, type: "GithubRequestRejected" });
	});

	it("lets Temporal retry a passing failure, such as a query GitHub gave up on", async () => {
		respond(502, { message: "Bad Gateway" });

		const error = await run();

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ message: expect.stringMatching(/GitHub answered HTTP 502/) });
	});
});

/** What the REST tests read of a repository. */
const NamedSchema = z.object({ name: z.string() });

/** Reads ledger through the REST API; a failure is returned, to inspect. */
function get() {
	return rest(
		(github) => github.rest.repos.get({ owner: "galal", repo: "ledger" }),
		NamedSchema,
	).catch((error: unknown) => error);
}

describe("rest", () => {
	it("runs the call with the token, and returns its data parsed", async () => {
		const fetch = respond(200, { name: "ledger", private: false });

		expect(await get()).toEqual({ name: "ledger" });
		const [url, init] = fetch.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.github.com/repos/galal/ledger");
		expect(JSON.stringify(init?.headers)).toMatch(/github-token/);
	});

	it("answers null for what is not there: a repository gone (404), or empty (409)", async () => {
		respond(404, { message: "Not Found" });
		expect(await get()).toBeNull();

		vi.restoreAllMocks();
		respond(409, { message: "Git Repository is empty." });
		expect(await get()).toBeNull();
	});

	it("gives up at once on a request GitHub refuses, or data in a shape we do not read", async () => {
		respond(401, { message: "Bad credentials" });
		expect(await get()).toMatchObject({ nonRetryable: true, type: "GithubRequestRejected" });

		vi.restoreAllMocks();
		respond(200, { full_name: "galal/ledger" });
		expect(await get()).toMatchObject({ nonRetryable: true, type: "GithubPayloadChanged" });
	});
});
