/**
 * The GitHub summary's activities against D1 in memory and a local bucket, with Anthropic's API stood in
 * for at `fetch`: reading what Haiku writes the summary from, keeping it, asking Haiku, and collecting a
 * batched answer.
 */
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { BATCH_ID } from "@test/ids";
import { githubReport } from "@test/interview";
import { brief } from "@test/linkedin";
import { githubSummary, HAIKU_TOKENS, serveHaiku, sourcesMessage } from "@test/summary";
import { type ApplicationId, type ClefQuestions, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { GithubReport } from "@xhire/db/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	askForGithubSummary,
	collectGithubSummary,
	readGithubSummarySources,
} from "@/activities/summary/github";
import { buildOutputFormat } from "@/clients/anthropic";
import { GithubSummarySchema, renderGithubSummaryMessage } from "@/summary/github";

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** Where analysing the GitHub kept what it sent Clef. */
const GITHUB_FILES = storage.applications.analysis.prompts.github;

/** The GitHub summary's files, as the workflow names them. */
const GITHUB_SUMMARY_FILES = storage.applications.analysis.prompts.summary.github;

/** The question Clef was asked about the repository it read closely. */
const REPOSITORY_QUESTIONS: ClefQuestions = {
	tests: {
		type: "choice",
		instructions: "How well is the repository tested?",
		criteria: { some: "Some tests.", thorough: "Thorough tests." },
	},
};

/** The question Clef was asked about their pull request. */
const PULL_REQUEST_QUESTIONS: ClefQuestions = {
	"kind-1": {
		type: "choice",
		instructions: "Pull request 1: what kind of change does it make?",
		criteria: { fix: "A fix.", feature: "A feature." },
	},
};

/** Turns what is kept into the bucket's bytes. */
const encoder = new TextEncoder();

/** What the bucket keeps under the key, which must be there. */
function kept(key: string): string {
	const found = text(key);
	if (found === null) throw new Error(`Nothing is kept under ${key}`);
	return found;
}

/**
 * Saves what reading the GitHub found, each request's questions kept where Clef was asked them; with
 * `pullRequests` false, Clef was asked nothing about pull requests.
 */
async function analyzeGithub({
	applicationId,
	pullRequests,
}: {
	applicationId: ApplicationId;
	pullRequests: boolean;
}): Promise<GithubReport> {
	const pickPrompt = GITHUB_FILES.pick.prompt(applicationId);
	const pullRequestsPrompt = GITHUB_FILES.pullRequests.prompt(applicationId);
	put(
		GITHUB_FILES.repositories.repository.questions(applicationId, "ledger"),
		encoder.encode(JSON.stringify(REPOSITORY_QUESTIONS)),
	);
	if (pullRequests)
		put(
			GITHUB_FILES.pullRequests.questions(applicationId),
			encoder.encode(JSON.stringify(PULL_REQUEST_QUESTIONS)),
		);
	const report: GithubReport = {
		...githubReport,
		pick: { repositories: ["ledger"], answers: {}, prompt: pickPrompt },
		openSource: {
			...githubReport.openSource,
			level: "occasional",
			pullRequestCount: 3,
			mergedCount: 1,
			issueCount: 2,
			pullRequests: [],
			issues: [],
			answers: pullRequests ? { "kind-1": { fix: 0.9, feature: 0.1 } } : {},
			prompt: pullRequests ? pullRequestsPrompt : null,
		},
	};
	await models.analyses.save({ applicationId, source: "github", version: 1, createdAt: 1, report });
	return report;
}

/** askForGithubSummary run as Temporal runs an activity, where it heartbeats as Haiku streams. */
function askInActivity(args: Parameters<typeof askForGithubSummary>[0]) {
	return new MockActivityEnvironment().run(askForGithubSummary, args);
}

/** The settings the activities read: the bucket's and Anthropic's. */
beforeAll(() => {
	stubEnv();
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
	vi.stubEnv("ANTHROPIC_MODE", "direct");
});

/** A database of its own for each test. */
beforeEach(() => {
	memoryDb();
});

/** Undoes each test's stand-ins for `fetch`. */
afterEach(() => {
	vi.restoreAllMocks();
});

/** Undoes the settings once the file's tests are done. */
afterAll(() => {
	vi.unstubAllEnvs();
});

describe("readGithubSummarySources", () => {
	it("gives what our code counted, the pull requests' questions, and each repository with its questions", async () => {
		const applicationId = await application({ linkedin: null, github: "galal" });
		const report = await analyzeGithub({ applicationId, pullRequests: true });

		expect(await readGithubSummarySources(applicationId)).toEqual({
			activity: report.activity,
			openSource: { level: "occasional", mergedCount: 1, pullRequestCount: 3, issueCount: 2 },
			pullRequestQuestions: PULL_REQUEST_QUESTIONS,
			pullRequestAnswers: { "kind-1": { fix: 0.9, feature: 0.1 } },
			repositories: [
				{
					commits: 200,
					conventional: "most",
					clefQuestions: REPOSITORY_QUESTIONS,
					clefAnswers: { tests: { thorough: 0.6, some: 0.4 } },
				},
			],
		});
	});

	it("gives nothing the candidate named, so the message never shows their repository's name", async () => {
		const applicationId = await application({ linkedin: null, github: "galal" });
		await analyzeGithub({ applicationId, pullRequests: true });

		const sources = await readGithubSummarySources(applicationId);
		if (sources === null) throw new Error("the GitHub should be summarised");

		expect(JSON.stringify(sources)).not.toContain("ledger");
		const message = renderGithubSummaryMessage(brief, sources);
		expect(message).not.toContain("ledger");
		expect(message).toContain("## Repository 1");
	});

	it("gives no pull requests' questions when Clef was asked nothing about them", async () => {
		const applicationId = await application({ linkedin: null, github: "galal" });
		await analyzeGithub({ applicationId, pullRequests: false });

		expect(await readGithubSummarySources(applicationId)).toMatchObject({
			pullRequestQuestions: null,
			pullRequestAnswers: {},
		});
	});

	it("gives nothing for a GitHub not analyzed, skipped, or with no repository to pick from", async () => {
		const applicationId = await application({ linkedin: null, github: "galal" });

		expect(await readGithubSummarySources(applicationId)).toBeNull();

		const skipped: GithubReport = {
			skipped: "no-github",
			activity: null,
			pick: null,
			repositories: [],
			openSource: null,
		};
		await models.analyses.save({
			applicationId,
			source: "github",
			version: 1,
			createdAt: 1,
			report: skipped,
		});
		expect(await readGithubSummarySources(applicationId)).toBeNull();

		await models.analyses.save({
			applicationId,
			source: "github",
			version: 1,
			createdAt: 1,
			report: { ...githubReport, pick: { repositories: [], answers: {}, prompt: null } },
		});
		expect(await readGithubSummarySources(applicationId)).toBeNull();
	});
});

describe("askForGithubSummary", () => {
	it("keeps the schema, asks Haiku with the GitHub's cached instructions, and reads and checks its answer", async () => {
		const applicationId = await application({ linkedin: null, github: "galal" });
		const posted = serveHaiku(githubSummary());

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: GITHUB_SUMMARY_FILES.attempt(applicationId, 1),
			schemaKey: GITHUB_SUMMARY_FILES.schema(applicationId),
		});

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: githubSummary(), failed: [], tokens: HAIKU_TOKENS },
		});
		expect(JSON.parse(kept(GITHUB_SUMMARY_FILES.schema(applicationId)))).toEqual(
			buildOutputFormat(GithubSummarySchema).schema,
		);
		const [request] = posted;
		expect(JSON.parse(kept(GITHUB_SUMMARY_FILES.attempt(applicationId, 1)))).toMatchObject({
			...request,
		});
		expect(request?.system.at(0)?.text).toContain("# The GitHub");
		expect(request?.output_config.format).toEqual(buildOutputFormat(GithubSummarySchema));
		expect(request?.messages).toEqual([sourcesMessage("# What the analysis read")]);
	});

	it("names the rules a summary breaks", async () => {
		const applicationId = await application({ linkedin: null, github: "galal" });
		serveHaiku(
			githubSummary({
				focused: { rationale: "It judges a repository not read closely.", isSatisfied: false },
			}),
		);

		const asked = await askInActivity({
			applicationId,
			message: "# What the analysis read",
			feedback: null,
			requestKey: GITHUB_SUMMARY_FILES.attempt(applicationId, 1),
			schemaKey: GITHUB_SUMMARY_FILES.schema(applicationId),
		});

		expect(asked).toMatchObject({
			kind: "answered",
			checked: {
				failed: [{ key: "focused", rationale: "It judges a repository not read closely." }],
			},
		});
	});
});

describe("collectGithubSummary", () => {
	it("reads and checks the answer of a batch that has ended", async () => {
		serveHaiku(githubSummary());

		expect(await collectGithubSummary(BATCH_ID)).toEqual({
			answer: githubSummary(),
			failed: [],
			tokens: HAIKU_TOKENS,
		});
	});
});
