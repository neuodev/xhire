import { ApplicationFailure } from "@temporalio/activity";
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { mockGithub } from "@test/github";
import { models } from "@xhire/db/node";
import { renderEmail } from "@xhire/email";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
	type AssessmentEmail,
	archiveIssues,
	archiveRepository,
	assignAssessment,
	markAssessmentDormant,
	sendAssessmentEmail,
} from "@/activities/assessment";
import { bundle } from "@/assessment/bundle";

vi.mock("@/assessment/bundle", () => ({ bundle: vi.fn() }));

/** The local bucket the archive is written to. */
const { text, stubEnv } = await localBucket("xhire");

beforeAll(() => {
	memoryDb();
});

beforeEach(() => {
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "abc123");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
	vi.stubEnv("APP_URL", "https://xhire.net");
	vi.stubEnv("GITHUB_TOKEN", "github-token");
	stubEnv();
});

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
});

/** Cloudflare's endpoint for sending from the test account. */
const SEND_URL = "https://api.cloudflare.com/client/v4/accounts/abc123/email/sending/send";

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
				id: "user_1",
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
		{ template: "assessment-reminder", line: "submit" },
		{ template: "assessment-submission" },
	])(
		"sends $template about the job in the candidate's language, linking to the assessment",
		async (email) => {
			const applicationId = await application({ linkedin: null, locale: "en" });
			const fetch = answer("Galal");

			await sendAssessmentEmail({ applicationId, email });

			const link = `https://xhire.net/c/applications/${applicationId}/assessment`;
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
			applicationId: crypto.randomUUID(),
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

		await markAssessmentDormant({ applicationId, dormantAt: 3, line: "start" });

		expect(await models.assessments.submissions.get(applicationId)).toMatchObject({ dormantAt: 3 });
	});
});

/** The repository the candidate submits. */
const REPOSITORY_URL = "https://github.com/galal/rate-limiter";

/** An application whose candidate submitted REPOSITORY_URL. */
async function submittedApplication(): Promise<string> {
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
function inActivity(applicationId: string): Promise<void> {
	return new MockActivityEnvironment().run(archiveRepository, applicationId);
}

describe("archiveRepository", () => {
	it("keeps the submitted repository's bundle in the application's archive", async () => {
		const applicationId = await submittedApplication();
		vi.mocked(bundle).mockResolvedValueOnce(new TextEncoder().encode("bundle"));

		await inActivity(applicationId);

		expect(bundle).toHaveBeenCalledWith(REPOSITORY_URL, expect.any(AbortSignal));
		expect(text(`assessments/${applicationId}/repo.bundle`)).toBe("bundle");
	});

	it("keeps nothing of an empty repository", async () => {
		const applicationId = await submittedApplication();
		vi.mocked(bundle).mockResolvedValueOnce(null);

		await inActivity(applicationId);

		expect(text(`assessments/${applicationId}/repo.bundle`)).toBeNull();
	});

	it("fails without retry for an application with no submission", async () => {
		const applicationId = await application({ linkedin: null });

		const failure = await inActivity(applicationId).catch((error: unknown) => error);

		expect(failure).toMatchObject({ type: "NothingSubmitted", nonRetryable: true });
	});
});

describe("archiveIssues", () => {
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

		await archiveIssues(applicationId);

		const kept = (name: string) => JSON.parse(String(text(`assessments/${applicationId}/${name}`)));
		expect(kept("issues.json")).toEqual([issue]);
		expect(kept("pulls.json")).toEqual([pull]);
	});

	it("keeps nothing of a repository gone since it was submitted", async () => {
		const applicationId = await submittedApplication();
		const gone = () => new Response(null, { status: 404 });
		mockGithub(
			{},
			{ "/repos/galal/rate-limiter/issues": gone(), "/repos/galal/rate-limiter/pulls": gone() },
		);

		await archiveIssues(applicationId);

		expect(text(`assessments/${applicationId}/issues.json`)).toBeNull();
	});
});
