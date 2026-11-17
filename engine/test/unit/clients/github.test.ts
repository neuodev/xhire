import { ApplicationFailure } from "@temporalio/activity";
import { gql } from "@xhire/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { GithubSchema } from "@/activities/github/graphql";
import { callGitHubRestApi, queryGithub } from "@/clients/github";

/** A query for a user's login, by their login: the smallest a test can send. */
const VIEWER = gql
	.schema<GithubSchema>()
	.query("Viewer")
	.variable("login", "String!")
	.field("user", (user) => user.args({ login: gql.variable("login") }).select("login"));

/** What VIEWER answers, read exactly. */
const ViewerSchema = z.strictObject({ user: z.strictObject({ login: z.string() }).nullable() });

/** When GitHub's limit resets, in seconds since the epoch, as X-RateLimit-Reset gives it. */
const RESET_S = 1_800_000_000;

/** The clock, in ms since the epoch, while a test fixes it. */
const NOW = Date.UTC(2026, 9, 20, 17, 0);

/** Runs VIEWER for `login`; a failure is returned, to inspect. */
function queryViewer(login = "galal") {
	return queryGithub(VIEWER, { login }, ViewerSchema).catch((error: unknown) => error);
}

/** Answers the next request with this status, body and headers, and returns the mock to inspect it. */
function answerFetch(status: number, body: unknown, headers: Record<string, string> = {}) {
	return vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body, { status, headers }));
}

beforeEach(() => {
	vi.stubEnv("GITHUB_TOKEN", "github-token");
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

describe("queryGithub", () => {
	it("sends the query and its variables with the token, and returns the data parsed", async () => {
		const fetchMock = answerFetch(200, { data: { user: { login: "galal" } } });

		expect(await queryGithub(VIEWER, { login: "galal" }, ViewerSchema)).toEqual({
			user: { login: "galal" },
		});
		const [url, init] = fetchMock.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.github.com/graphql");
		expect(init).toMatchObject({ method: "POST" });
		expect(JSON.stringify(init?.headers)).toMatch(/github-token/);
		expect(JSON.parse(String(init?.body))).toEqual({
			query: VIEWER.print(),
			variables: { login: "galal" },
		});
	});

	it("answers a login that names no user with its field null, for the caller to decide", async () => {
		answerFetch(200, {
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

		expect(await queryViewer("github")).toEqual({ user: null });
	});

	it("answers an item the token may not see with its field null, the rest of the data whole", async () => {
		answerFetch(200, {
			data: { user: null },
			errors: [
				{
					type: "FORBIDDEN",
					path: ["user"],
					message:
						"The 'acme' organization forbids access via a fine-grained personal access tokens if the token's lifetime is greater than 366 days.",
				},
			],
		});

		expect(await queryViewer()).toEqual({ user: null });
	});

	it("lets Temporal retry a FORBIDDEN that came with no data, as the query failed whole", async () => {
		const forbidden = { type: "FORBIDDEN", message: "Resource protected by SAML enforcement." };

		answerFetch(200, { data: null, errors: [forbidden] });
		expect(await queryViewer()).toMatchObject({
			message: expect.stringMatching(/SAML enforcement/),
		});

		vi.restoreAllMocks();
		answerFetch(200, { errors: [forbidden] });
		const error = await queryViewer();
		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ message: expect.stringMatching(/SAML enforcement/) });
	});

	it("says each of GitHub's messages once, however many items failed with it", async () => {
		answerFetch(200, {
			data: null,
			errors: [
				{ type: "INTERNAL", message: "Timed out on acme" },
				{ type: "INTERNAL", message: "Timed out on acme" },
				{ type: "INTERNAL", message: "Timed out on globex" },
			],
		});

		expect(await queryViewer()).toMatchObject({
			message: "GitHub's GraphQL failed: Timed out on acme; Timed out on globex",
		});
	});

	it("gives up at once on data in a shape we do not read", async () => {
		answerFetch(200, { data: { user: { name: "Galal" } } });

		const error = await queryViewer();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			nonRetryable: true,
			type: "GithubPayloadChanged",
			message: expect.stringMatching(/GitHub's answer to Viewer came in a shape we do not read/),
		});
	});

	it("lets Temporal retry any other error in the answer, such as GitHub timing out", async () => {
		answerFetch(200, {
			data: null,
			errors: [{ message: "Something went wrong while executing your query." }],
		});

		const error = await queryViewer();

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			message: expect.stringMatching(/GitHub's GraphQL failed: Something went wrong/),
		});
	});

	it("lets Temporal retry a query GitHub gave up on whole, answering errors and no data", async () => {
		answerFetch(200, { errors: [{ message: "Something went wrong while executing your query." }] });

		const error = await queryViewer();

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ message: expect.stringMatching(/GitHub's GraphQL failed/) });
	});

	it("gives up at once on an HTTP error, such as a bad token", async () => {
		answerFetch(401, { message: "Bad credentials" });

		const error = await queryViewer();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ nonRetryable: true, type: "GithubRequestRejected" });
	});

	it("stops at a rate limit, naming GitHub's reset for the workflow to wait out", async () => {
		answerFetch(
			403,
			{ message: "API rate limit exceeded" },
			{ "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_S) },
		);

		const error = await queryViewer();

		expect(error).toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({
			nonRetryable: true,
			type: "GithubRateLimited",
			details: [RESET_S * 1000 + 1000],
		});
	});

	it("stops at a secondary limit, waiting what Retry-After says, or a minute", async () => {
		vi.spyOn(Date, "now").mockReturnValue(NOW);
		answerFetch(429, { message: "Too many requests" }, { "retry-after": "30" });
		expect(await queryViewer()).toMatchObject({
			type: "GithubRateLimited",
			details: [NOW + 30_000],
		});

		vi.mocked(globalThis.fetch).mockRestore();
		answerFetch(403, { message: "You have exceeded a secondary rate limit" });
		expect(await queryViewer()).toMatchObject({
			type: "GithubRateLimited",
			details: [NOW + 60_000],
		});
	});

	it("stops when GraphQL's points run out, which GitHub answers with 200", async () => {
		answerFetch(
			200,
			{ data: null, errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }] },
			{ "x-ratelimit-remaining": "0", "x-ratelimit-reset": String(RESET_S) },
		);

		expect(await queryViewer()).toMatchObject({
			type: "GithubRateLimited",
			details: [RESET_S * 1000 + 1000],
		});
	});

	it("gives up at once on any other 403, such as a token without access", async () => {
		answerFetch(403, { message: "Resource not accessible by personal access token" });

		expect(await queryViewer()).toMatchObject({
			nonRetryable: true,
			type: "GithubRequestRejected",
		});
	});

	it("lets Temporal retry a passing failure, such as a query GitHub gave up on", async () => {
		answerFetch(502, { message: "Bad Gateway" });

		const error = await queryViewer();

		expect(error).not.toBeInstanceOf(ApplicationFailure);
		expect(error).toMatchObject({ message: expect.stringMatching(/GitHub answered HTTP 502/) });
	});
});

/** What the REST tests read of a repository. */
const NamedSchema = z.object({ name: z.string() });

/** Reads ledger through the REST API; a failure is returned, to inspect. */
function getLedger() {
	return callGitHubRestApi(
		(octokit) => octokit.rest.repos.get({ owner: "galal", repo: "ledger" }),
		NamedSchema,
	).catch((error: unknown) => error);
}

describe("callGitHubRestApi", () => {
	it("runs the call with the token, and returns its data parsed", async () => {
		const fetchMock = answerFetch(200, { name: "ledger", private: false });

		expect(await getLedger()).toEqual({ name: "ledger" });
		const [url, init] = fetchMock.mock.calls.at(0) ?? [];
		expect(url).toBe("https://api.github.com/repos/galal/ledger");
		expect(JSON.stringify(init?.headers)).toMatch(/github-token/);
	});

	it("answers null for what is not there: a repository gone (404), or empty (409)", async () => {
		answerFetch(404, { message: "Not Found" });
		expect(await getLedger()).toBeNull();

		vi.restoreAllMocks();
		answerFetch(409, { message: "Git Repository is empty." });
		expect(await getLedger()).toBeNull();
	});

	it("gives up at once on an HTTP error, or data in a shape we do not read", async () => {
		answerFetch(401, { message: "Bad credentials" });
		expect(await getLedger()).toMatchObject({ nonRetryable: true, type: "GithubRequestRejected" });

		vi.restoreAllMocks();
		answerFetch(200, { full_name: "galal/ledger" });
		expect(await getLedger()).toMatchObject({ nonRetryable: true, type: "GithubPayloadChanged" });
	});
});
