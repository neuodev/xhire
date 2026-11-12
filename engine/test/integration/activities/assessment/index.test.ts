/**
 * The assessment activities against D1 in memory and a local bucket, with Clerk's, Cloudflare's,
 * GitHub's and Clef's APIs stood in for: sending the assessment's emails, assigning it, archiving
 * what the candidate submitted, reading that archive back, and judging it.
 */
import { ApplicationFailure } from "@temporalio/activity";
import { MockActivityEnvironment } from "@temporalio/testing";
import { submission } from "@test/assessment";
import { localBucket } from "@test/bucket";
import { mockClef } from "@test/clef";
import { application, memoryDb } from "@test/db";
import { bundled, cleanUp } from "@test/git";
import { mockGithub } from "@test/github";
import { readTarball } from "@test/tar";
import {
	type ApplicationId,
	ApplicationIdSchema,
	CLOUDFLARE,
	HOSTS_BY_ENVIRONMENT,
	newApplicationId,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import { renderEmail } from "@xhire/email";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	type AssessmentEmail,
	archiveHead,
	archiveIssuesAndPulls,
	archiveRepository,
	assignAssessment,
	judgeSubmission,
	markAssessmentDormant,
	readArchivedPlanFiles,
	readSubmission,
	sendAssessmentEmail,
} from "@/activities/assessment";
import { bundle } from "@/assessment/bundle";
import { DESCRIPTION_CHARACTERS, TITLE_CHARACTERS } from "@/assessment/criteria";

vi.mock("@/assessment/bundle", () => ({ bundle: vi.fn() }));

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket the archive is written to and read from. */
const { put, text, bytes, stubEnv } = await localBucket("xhire");

/** One database for the file: every test makes an application of its own. */
beforeAll(() => {
	memoryDb();
});

/** The settings the activities read, the bucket's among them, set anew before each test. */
beforeEach(() => {
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
	vi.stubEnv("GITHUB_TOKEN", "github-token");
	stubEnv();
});

/** Undoes each test's stand-ins and settings, and removes the repositories it made on disk. */
afterEach(async () => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	await cleanUp();
});

/** Cloudflare's endpoint for sending from the test account. */
const SEND_URL = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE.account}/email/sending/send`;

/**
 * Answers Clerk with the company, Xhire, and the candidate, by `firstName`, and Cloudflare with a
 * sent email; gives the fetch spy, to read what was sent.
 */
function answer(firstName: string | null) {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
		if (String(url) === SEND_URL) return Response.json({ result: { message_id: "msg_1" } });
		if (String(url).includes("/organizations/")) return Response.json({ name: "Xhire" });
		return Response.json([
			{
				id: "8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a",
				first_name: firstName,
				last_name: null,
				primary_email_address_id: "idn_1",
				email_addresses: [{ id: "idn_1", email_address: "galal@xhire.net" }],
			},
		]);
	});
}

/** The body of the email sent to Cloudflare. */
function sent(fetch: ReturnType<typeof answer>): unknown {
	const call = fetch.mock.calls.find(([url]) => String(url) === SEND_URL);
	if (call === undefined) throw new Error("no email was sent");
	const [, init] = call;
	return JSON.parse(String(init?.body));
}

describe("sendAssessmentEmail", () => {
	it.each<AssessmentEmail>([
		{ template: "assessment-invitation" },
		{ template: "assessment-reminder", type: "submit" },
		{ template: "assessment-submission" },
	])(
		"sends $template about the job in the candidate's language, linking to the assessment",
		async (email) => {
			const applicationId = await application({ linkedin: null, locale: "en" });
			const fetch = answer("Galal");

			await sendAssessmentEmail({ applicationId, email });

			const link = `${HOSTS_BY_ENVIRONMENT.development.appUrlByDeployment.main}/c/applications/${applicationId}/assessment`;
			const { subject, html, text } = await renderEmail({
				...email,
				locale: "en",
				name: "Galal",
				role: "Senior Backend Engineer",
				company: "Xhire",
				link,
			});
			expect(sent(fetch)).toMatchObject({ to: "galal@xhire.net", subject, html, text });
		},
	);

	it("fails without retry, sending nothing, for a candidate with no first name", async () => {
		const applicationId = await application({ linkedin: null });
		const fetch = answer(null);

		const failure = await sendAssessmentEmail({
			applicationId,
			email: { template: "assessment-invitation" },
		}).catch((error: unknown) => error);

		expect(failure).toBeInstanceOf(ApplicationFailure);
		expect(failure).toMatchObject({ type: "CandidateUnreachable", nonRetryable: true });
		expect(fetch.mock.calls.some(([url]) => String(url) === SEND_URL)).toBe(false);
	});

	it("fails without retry for an unknown application", async () => {
		const failure = await sendAssessmentEmail({
			applicationId: newApplicationId(),
			email: { template: "assessment-invitation" },
		}).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "ApplicationNotFound", nonRetryable: true });
	});
});

describe("assignAssessment", () => {
	it("assigns the assessment, and gives the first assignment's moment on a retry", async () => {
		const applicationId = await application({ linkedin: null });

		expect(await assignAssessment({ applicationId, assignedAt: 1 })).toBe(1);
		expect(await assignAssessment({ applicationId, assignedAt: 2 })).toBe(1);
	});
});

describe("markAssessmentDormant", () => {
	it("marks the candidate's submission dormant", async () => {
		const applicationId = await application({ linkedin: null });
		await assignAssessment({ applicationId, assignedAt: 1 });

		await markAssessmentDormant({ applicationId, dormantAt: 3, type: "start" });

		expect(await models.assessments.submissions.readSubmission(applicationId)).toMatchObject({
			dormantAt: 3,
		});
	});
});

/** The repository the candidate submits. */
const REPOSITORY_URL = "https://github.com/galal/rate-limiter";

/** An application whose candidate submitted REPOSITORY_URL. */
async function submittedApplication(): Promise<ApplicationId> {
	const applicationId = await application({ linkedin: null });
	const { submissions } = models.assessments;
	await submissions.assign({ applicationId, assignedAt: 1 });
	await submissions.open({ applicationId, openedAt: 2 });
	await submissions.submit({
		applicationId,
		repositoryUrl: REPOSITORY_URL,
		submittedAt: 3,
	});
	return applicationId;
}

/** Runs archiveRepository as Temporal runs an activity, with its context. */
function inActivity(applicationId: ApplicationId): Promise<void> {
	return new MockActivityEnvironment().run(archiveRepository, applicationId);
}

describe("archiveRepository", () => {
	it("keeps the submitted repository's bundle, leaving its HEAD to archiveHead", async () => {
		const applicationId = await submittedApplication();
		vi.mocked(bundle).mockResolvedValueOnce(
			await bundled([{ message: "feat: limit", files: { "README.md": "# Limiter" } }]),
		);

		await inActivity(applicationId);

		expect(bundle).toHaveBeenCalledWith(REPOSITORY_URL, expect.any(AbortSignal));
		expect(bytes(storage.applications.assessment.bundle(applicationId))).not.toBeNull();
		expect(bytes(storage.applications.assessment.head(applicationId))).toBeNull();
	});

	it("keeps nothing of an empty repository", async () => {
		const applicationId = await submittedApplication();
		vi.mocked(bundle).mockResolvedValueOnce(null);

		await inActivity(applicationId);

		expect(text(`applications/${applicationId}/assessment/repo.bundle`)).toBeNull();
	});

	it("fails without retry for an application with no submission", async () => {
		const applicationId = await application({ linkedin: null });

		const failure = await inActivity(applicationId).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "NothingSubmitted", nonRetryable: true });
	});
});

describe("archiveIssuesAndPulls", () => {
	it("keeps the issues, without the pull requests GitHub lists among them, and the pull requests", async () => {
		const applicationId = await submittedApplication();
		const issue = { number: 1, title: "Limit per key" };
		const pull = { number: 2, title: "Add a sliding window" };
		mockGithub(
			{},
			{
				"/repos/galal/rate-limiter/issues": [issue, { ...pull, pull_request: { url: "…" } }],
				"/repos/galal/rate-limiter/pulls": [pull],
			},
		);

		await archiveIssuesAndPulls(applicationId);

		/** What the archive holds under this file name, parsed. */
		const kept = (name: string) =>
			JSON.parse(String(text(`applications/${applicationId}/assessment/${name}`)));
		expect(kept("issues.json")).toEqual([issue]);
		expect(kept("pulls.json")).toEqual([pull]);
	});

	it("keeps nothing of a repository gone since it was submitted", async () => {
		const applicationId = await submittedApplication();
		/** GitHub's answer for a repository that no longer exists. */
		const gone = () => new Response(null, { status: 404 });
		mockGithub(
			{},
			{ "/repos/galal/rate-limiter/issues": gone(), "/repos/galal/rate-limiter/pulls": gone() },
		);

		await archiveIssuesAndPulls(applicationId);

		expect(text(`applications/${applicationId}/assessment/issues.json`)).toBeNull();
	});
});

/** Items as GitHub's REST API lists them, as the archive keeps them. */
function archived(items: object[]): Uint8Array {
	return new TextEncoder().encode(JSON.stringify(items));
}

/** An issue as GitHub's REST API lists it, with a field evaluating does not read. */
function issue(number: number, createdAt: string, state = "open") {
	return { number, title: `Issue ${number}`, body: null, state, created_at: createdAt, labels: [] };
}

describe("readSubmission", () => {
	/** Runs readSubmission as Temporal runs an activity, with its context. */
	const read = (applicationId: ApplicationId) =>
		new MockActivityEnvironment().run(readSubmission, applicationId);

	it("reads the assessment, and the repository and its history from the archive", async () => {
		const applicationId = await submittedApplication();
		const archive = `applications/${applicationId}/assessment`;
		const title = "t".repeat(TITLE_CHARACTERS + 1);
		const description = "z".repeat(DESCRIPTION_CHARACTERS + 1);
		put(
			`${archive}/repo.bundle`,
			await bundled([{ message: "feat: limit requests", files: { "README.md": "# Limiter" } }]),
		);
		put(
			`${archive}/pulls.json`,
			archived([
				{ ...issue(1, "2026-09-01T10:00:00Z", "closed"), merged_at: "2026-09-02T10:00:00Z" },
				{ ...issue(2, "2026-09-03T10:00:00Z"), title, body: description, merged_at: null },
			]),
		);
		put(`${archive}/issues.json`, archived([issue(3, "2026-09-01T09:00:00Z", "closed")]));

		expect(await read(applicationId)).toEqual({
			instructions: "## Context\n\nLimit each client to 10 requests a second.",
			rubric: ["Returns 429 once a client goes over its limit."],
			paths: ["README.md"],
			summary: expect.objectContaining({ files: 1, sourceFiles: 0 }),
			files: { read: [{ path: "README.md", text: "# Limiter", bytes: 9 }], unread: 0 },
			commits: {
				latest: [expect.objectContaining({ headline: "feat: limit requests" })],
				total: 1,
			},
			pullRequests: {
				latest: [
					{
						number: 2,
						title: `${title.slice(0, TITLE_CHARACTERS - 1)}…`,
						body: `${description.slice(0, DESCRIPTION_CHARACTERS - 1)}…`,
						state: "open",
						createdAt: Date.parse("2026-09-03T10:00:00Z"),
						merged: false,
					},
					expect.objectContaining({ number: 1, merged: true }),
				],
				total: 2,
				mergedCount: 1,
			},
			issues: {
				latest: [
					{
						number: 3,
						title: "Issue 3",
						body: null,
						state: "closed",
						createdAt: Date.parse("2026-09-01T09:00:00Z"),
					},
				],
				total: 1,
				closedCount: 1,
			},
		});
	});

	it("gives null when the archive holds no repository", async () => {
		expect(await read(await submittedApplication())).toBeNull();
	});

	it("fails without retry for an application with no assessment assigned", async () => {
		const applicationId = await application({ linkedin: null });

		const failure = await read(applicationId).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "AssessmentNotAssigned", nonRetryable: true });
	});
});

describe("judgeSubmission", () => {
	it("asks Clef about the whole submission in one request, keeping its text", async () => {
		const applicationId = ApplicationIdSchema.parse("0b6f6b2e-5d1c-4a1f-9a3e-2f7c1d9e8b40");
		const requests = mockClef({ "rubric-1": { met: 0.9, "partly-met": 0.1 } });

		const judged = await judgeSubmission({ applicationId, submission: submission() });

		const [request, ...rest] = requests;
		if (request === undefined) throw new Error("Clef should be asked");
		expect(rest).toEqual([]);
		expect(judged.answers["rubric-1"]).toEqual({ met: 0.9, "partly-met": 0.1 });
		const prompt = `applications/${applicationId}/assessment/prompts/evaluation/prompt.txt`;
		expect(judged.prompt).toBe(prompt);
		expect(text(prompt)).toBe(request.state);
		expect(Object.keys(request.questions)).toEqual(expect.arrayContaining(["rubric-1", "issues"]));
	});
});

/** The application whose repository is archived. */
const APPLICATION = ApplicationIdSchema.parse("0b6f2c9e-1d3a-4c5b-8e7f-9a0b1c2d3e4f");

/** An application whose archive holds nothing. */
const EMPTY = ApplicationIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** Archives a repository of these files, under APPLICATION. */
async function archiveRepositoryWith(files: Record<string, string | Uint8Array>): Promise<void> {
	const archive = await bundled([{ message: "feat: limit requests", files }]);
	put(`applications/${APPLICATION}/assessment/repo.bundle`, archive);
}

describe("archiveHead", () => {
	/** Runs archiveHead as Temporal runs an activity, with its context. */
	const runArchiveHead = (applicationId: ApplicationId) =>
		new MockActivityEnvironment().run(archiveHead, applicationId);

	it("keeps the repository's HEAD as one .tar.gz, for the call to download once", async () => {
		const files = { "README.md": "# Limiter", "pnpm-lock.yaml": "lockfileVersion: 9" };
		await archiveRepositoryWith(files);

		const done = await runArchiveHead(APPLICATION);

		const kept = bytes(storage.applications.assessment.head(APPLICATION));
		if (kept === null) throw new Error("the archive should be kept");
		expect(done).toBe(true);
		expect(readTarball(kept)).toEqual(files);
	});

	it("says it did not when the archive holds no repository", async () => {
		const done = await runArchiveHead(EMPTY);

		expect(done).toBe(false);
		expect(bytes(storage.applications.assessment.head(EMPTY))).toBeNull();
	});
});

describe("readArchivedPlanFiles", () => {
	/** Runs readArchivedPlanFiles as Temporal runs an activity, with its context. */
	const runReadPlanFiles = (applicationId: ApplicationId) =>
		new MockActivityEnvironment().run(readArchivedPlanFiles, applicationId);

	it("reads what Sonnet reads: the readable files, whole, the README first", async () => {
		await archiveRepositoryWith({
			"src/index.ts": "export const limit = 10;\n",
			"README.md": "# Limiter",
			"pnpm-lock.yaml": "lockfileVersion: 9",
			"assets/logo.svg": "<svg />",
			".env": "SECRET=1",
			"src/blob.ts": new Uint8Array([104, 0, 105]),
		});

		const files = await runReadPlanFiles(APPLICATION);

		expect(files).toEqual([
			{ path: "README.md", text: "# Limiter", bytes: 9 },
			{ path: "src/index.ts", text: "export const limit = 10;\n", bytes: 25 },
		]);
	});

	it("gives null when the archive holds no repository", async () => {
		expect(await runReadPlanFiles(EMPTY)).toBeNull();
	});
});
