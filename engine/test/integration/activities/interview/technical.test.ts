import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { bundled, cleanUp } from "@test/git";
import { buildPlan, FILES, LIMITER } from "@test/technical";
import { ApplicationIdSchema, InterviewIdSchema, storage } from "@xhire/common";
import { models } from "@xhire/db/node";
import { renderEmail } from "@xhire/email";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { type Applicant, loadApplication } from "@/activities/application";
import {
	askForTechnicalPlan,
	collectTechnicalPlan,
	readTechnicalPlanSources,
	sendTechnicalInvitation,
	storeTechnicalPlan,
	storeTechnicalPlanPrompt,
	type TechnicalPlanSources,
} from "@/activities/interview/technical";
import { PLAN_FORMAT } from "@/interview/technical/request";

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** Where the plan's text, and its first request, are kept, as the workflow names them. */
const PROMPT = "prompts/0b6f/interviews/7c1e/plan.txt";
const REQUEST = "prompts/0b6f/interviews/7c1e/plan-attempt-1.request.json";

/** Cloudflare's endpoint for sending from the test account. */
const SEND_URL = "https://api.cloudflare.com/client/v4/accounts/abc123/email/sending/send";

/** What the stand-in API bills for each answer. */
const USAGE = {
	input_tokens: 9_000,
	output_tokens: 3_000,
	cache_creation_input_tokens: 1_500,
	cache_read_input_tokens: 0,
};

/** The tokens of USAGE, as the engine counts them. */
const TOKENS = {
	inputTokens: 9_000,
	outputTokens: 3_000,
	cacheWriteTokens: 1_500,
	cacheReadTokens: 0,
};

/** Sonnet's answer, writing `answer` as the plan. */
function buildMessage(answer: object) {
	return {
		id: "msg_1",
		type: "message",
		role: "assistant",
		model: "claude-sonnet-5-5",
		content: [{ type: "text", text: JSON.stringify(answer) }],
		stop_reason: "end_turn",
		stop_sequence: null,
		stop_details: null,
		usage: USAGE,
	};
}

/** Stands in for the Anthropic API: the Messages API answers with `answer`, and a batch ended with it. */
function serveClaude(answer: object): void {
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
		const { pathname } = new URL(String(input));
		if (pathname === "/v1/messages") return Response.json(buildMessage(answer));
		if (pathname === "/v1/messages/batches/msgbatch_1")
			return Response.json({
				id: "msgbatch_1",
				type: "message_batch",
				processing_status: "ended",
				results_url: "https://api.anthropic.com/v1/messages/batches/msgbatch_1/results",
			});
		if (pathname === "/v1/messages/batches/msgbatch_1/results")
			return new Response(
				JSON.stringify({
					custom_id: INTERVIEW,
					result: { type: "succeeded", message: buildMessage(answer) },
				}),
			);
		throw new Error(`Unexpected request to ${pathname}`);
	});
}

/** An application with its assessment assigned, and read as the workflow reads it. */
async function loadAssignedApplicant() {
	const applicationId = await application({ linkedin: "sara", locale: "en" });
	await models.assessments.submissions.assign({ applicationId, assignedAt: 1 });
	return loadApplication(applicationId);
}

/** Runs readTechnicalPlanSources as Temporal runs an activity, with its context. */
function runReadSources(applicant: Applicant): Promise<TechnicalPlanSources | null> {
	return new MockActivityEnvironment().run(readTechnicalPlanSources, applicant);
}

beforeAll(() => {
	stubEnv();
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
	vi.stubEnv("ANTHROPIC_MODE", "direct");
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
	vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", "abc123");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
	vi.stubEnv("APP_URL", "https://xhire.net");
});

beforeEach(() => {
	memoryDb();
});

afterEach(async () => {
	vi.restoreAllMocks();
	await cleanUp();
});

afterAll(() => {
	vi.unstubAllEnvs();
});

describe("readTechnicalPlanSources", () => {
	it("gives the job, the assessment's instructions and the repository, and the files read", async () => {
		const applicant = await loadAssignedApplicant();
		const bundle = await bundled([
			{ message: "feat: limit requests", files: { "src/limiter.ts": LIMITER } },
		]);
		put(storage.assessment.bundle(applicant.applicationId), bundle);

		const sources = await runReadSources(applicant);

		expect(sources?.files).toEqual(FILES);
		expect(sources?.message).toContain("Senior Backend Engineer");
		expect(sources?.message).toContain("Limit each client to 10 requests a second.");
		expect(sources?.message).toContain("export function refill(bucket, now) {");
	});

	it("gives null when the archive holds no repository", async () => {
		expect(await runReadSources(await loadAssignedApplicant())).toBeNull();
	});

	it("fails without retry for an application with no assessment assigned", async () => {
		const applicant = await loadApplication(await application({ linkedin: "sara" }));

		await expect(runReadSources(applicant)).rejects.toMatchObject({
			type: "AssessmentNotAssigned",
			nonRetryable: true,
		});
	});
});

describe("storeTechnicalPlanPrompt", () => {
	it("keeps the text Sonnet reads under the key the workflow names, and its schema next to it", async () => {
		await storeTechnicalPlanPrompt({ key: PROMPT, text: "# Job" });

		expect(text(PROMPT)).toBe("# Job");
		const schema = text("prompts/0b6f/interviews/7c1e/plan.schema.json");
		if (schema === null) throw new Error("The schema was not kept");
		expect(JSON.parse(schema)).toEqual(PLAN_FORMAT.schema);
	});
});

describe("askForTechnicalPlan", () => {
	/** Asks Sonnet from these arguments, as the workflow's first attempt does. */
	const askForFirstPlan = () =>
		askForTechnicalPlan({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: null,
			requestKey: REQUEST,
			files: FILES,
		});

	it("keeps the whole request, and reads and reviews the answer against the files", async () => {
		serveClaude(buildPlan());

		const asked = await askForFirstPlan();

		expect(asked).toEqual({
			kind: "answered",
			answer: { plan: buildPlan(), failed: [], tokens: TOKENS },
		});
		const kept = text(REQUEST);
		if (kept === null) throw new Error("The request was not kept");
		expect(JSON.parse(kept)).toMatchObject({ model: "claude-sonnet-5-5" });
	});

	it("names the rule a plan breaks by showing lines it did not read", async () => {
		const question = {
			groundedIn: "A file it invented.",
			anchor: "src/gone.ts:1-3",
			firstLine: "export function refill(bucket, now) {",
			truth: "Nothing.",
			question: "What does this do?",
			followUps: ["Why?"],
			listenFor: ["Anything."],
			minutes: 4,
			priority: "must",
		};
		serveClaude({
			...buildPlan(),
			sections: { ...buildPlan().sections, "weak-spots": { questions: [question] } },
		});

		const asked = await askForFirstPlan();

		expect(asked.kind).toBe("answered");
		if (asked.kind !== "answered") throw new Error("Sonnet should have answered");
		const reasons = asked.answer?.failed.map(({ rationale }) => rationale);
		expect(reasons?.join()).toContain("src/gone.ts");
	});
});

describe("collectTechnicalPlan", () => {
	it("reads and reviews the batched answer against the files", async () => {
		serveClaude(buildPlan());

		const answer = await collectTechnicalPlan({ batchId: "msgbatch_1", files: FILES });

		expect(answer).toEqual({ plan: buildPlan(), failed: [], tokens: TOKENS });
	});
});

describe("storeTechnicalPlan", () => {
	it("keeps the plan under the key the workflow names", async () => {
		const application = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");
		const key = storage.plans.plan(application, INTERVIEW);
		const plan = {
			version: 1,
			model: "claude-sonnet-5-5",
			prompt: PROMPT,
			createdAt: 1,
			plan: buildPlan(),
		};

		await storeTechnicalPlan({ key, plan });

		const kept = text(key);
		if (kept === null) throw new Error("The plan was not kept");
		expect(JSON.parse(kept)).toEqual(plan);
	});
});

describe("sendTechnicalInvitation", () => {
	it("emails the candidate about the job, in their language, linking to the interview", async () => {
		const applicationId = await application({ linkedin: null, locale: "en" });
		const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
			if (String(url) === SEND_URL) return Response.json({ result: { message_id: "msg_1" } });
			if (String(url).includes("/organizations/")) return Response.json({ name: "Xhire" });
			return Response.json([
				{
					id: "user_1",
					first_name: "Galal",
					last_name: null,
					primary_email_address_id: "idn_1",
					email_addresses: [{ id: "idn_1", email_address: "galal@xhire.net" }],
				},
			]);
		});

		await sendTechnicalInvitation(applicationId);

		const {
			subject,
			html,
			text: plain,
		} = await renderEmail({
			template: "technical-invitation",
			locale: "en",
			name: "Galal",
			role: "Senior Backend Engineer",
			company: "Xhire",
			link: `https://xhire.net/c/applications/${applicationId}/interview/technical`,
		});
		const call = fetch.mock.calls.find(([url]) => String(url) === SEND_URL);
		if (call === undefined) throw new Error("no email was sent");
		const [, init] = call;
		expect(JSON.parse(String(init?.body))).toMatchObject({
			to: "galal@xhire.net",
			subject,
			html,
			text: plain,
		});
		expect(plain).toContain("interview/technical");
	});
});
