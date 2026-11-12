/**
 * The interview activities against D1 in memory and a local bucket, with Clerk's, Cloudflare's and
 * Anthropic's APIs stood in for at `fetch`, and LiveKit's Egress API at its SDK: inviting and reminding
 * the candidate, gathering what the screening plan is written from, asking Sonnet for it, keeping it,
 * saving and ending the interview, and waiting for its recordings and keeping its video.
 */
import { MockActivityEnvironment } from "@temporalio/testing";
import { localBucket } from "@test/bucket";
import { streamedAnswer } from "@test/claude";
import { application, memoryDb } from "@test/db";
import { BATCH_ID } from "@test/ids";
import { cvReport, githubReport, linkedinReport, plan } from "@test/interview";
import { pdf } from "@test/pdf";
import {
	ApplicationIdSchema,
	CLOUDFLARE,
	HOSTS_BY_ENVIRONMENT,
	InterviewIdSchema,
	newInterviewId,
	newInterviewQuestionId,
	newSectionId,
	safe,
	storage,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import type { NewInterview } from "@xhire/db/schemas";
import { renderEmail } from "@xhire/email";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { type Applicant, loadApplication } from "@/activities/application";
import {
	askForPlan,
	awaitRecordings,
	collectPlan,
	endInterview,
	readPlanSources,
	saveInterview,
	saveVideo,
	sendInterviewInvitation,
	sendInterviewReminder,
	storePlan,
	storePlanPrompt,
} from "@/activities/interview";
import { buildOutputFormat } from "@/clients/anthropic";
import { callPlan, callSections, PlanSchema, StoredPlanSchema } from "@/interview/screening/plan";
import { revision } from "@/interview/shared";

vi.mock("@aws-sdk/client-s3", () => import("@test/s3"));

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** 2026-10-18, as the workflow's clock gives it. */
const NOW = Date.UTC(2026, 9, 18);

/** The interview the plan's requests are made for. */
const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** The request for an application's screening plan, as the workflow names its files. */
const PLAN = storage.applications.interviews.screening.prompts.plan;

/** The application the plan is for. */
const PLANNED = ApplicationIdSchema.parse("0b6f2c9e-4d1a-4c3b-9a7e-2f5d8c1b6a90");

/** Where the plan's first request is kept. */
const REQUEST = PLAN.attempt(PLANNED, 1);

/** Where the plan's second request is kept. */
const REQUEST_AGAIN = PLAN.attempt(PLANNED, 2);

/** What LiveKit answers: the recordings still running. */
const listEgress = vi.hoisted(() => vi.fn());

vi.mock("livekit-server-sdk", async (original) => ({
	...(await original<typeof import("livekit-server-sdk")>()),
	// The Egress API, with the one read the tests answer: a function, as the SDK's is called with new.
	EgressClient: function EgressClient() {
		return { listEgress };
	},
}));

/** When the invitation runs out, in ms. */
const EXPIRES_AT = 1;

/** Cloudflare's endpoint for sending from the test account. */
const SEND_URL = `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE.account}/email/sending/send`;

/** What the bucket keeps under the key, which must be there. */
function kept(key: string): string {
	const found = text(key);
	if (found === null) throw new Error(`Nothing is kept under ${key}`);
	return found;
}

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
function message(answer: object) {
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

/** The candidate's sources as the request sends them: one text block, the cache marked after it. */
function sourcesMessage(text: string) {
	return { role: "user", content: [{ type: "text", text, cache_control: { type: "ephemeral" } }] };
}

/** The request the client posts to the Messages API, as far as these tests read it. */
const PostedSchema = z.object({
	/** The model asked. */
	model: z.string(),
	/** The instructions, each block with its cache mark. */
	system: z.array(z.object({ text: z.string(), cache_control: z.object({ type: z.string() }) })),
	/** The conversation so far. */
	messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
	/** How hard to think, and the schema the answer must follow. */
	output_config: z.object({
		effort: z.string(),
		format: z.object({ type: z.string(), schema: z.unknown() }),
	}),
});

/**
 * Stands in for the Anthropic API: the Messages API answers with `answer`, a batch has ended
 * with it. Returns the bodies posted to the Messages API, which fill as they come.
 */
function serve(answer: object): z.infer<typeof PostedSchema>[] {
	const posted: z.infer<typeof PostedSchema>[] = [];
	vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
		const { pathname } = new URL(String(input));
		/** A request to the Messages API, recorded and answered by a stream. */
		if (pathname === "/v1/messages") {
			posted.push(PostedSchema.parse(JSON.parse(String(init?.body))));
			return streamedAnswer({
				content: [{ type: "text", text: JSON.stringify(answer) }],
				stop_reason: "end_turn",
				usage: USAGE,
			});
		}
		/** The batch, which has already ended. */
		if (pathname === "/v1/messages/batches/msgbatch_1")
			return Response.json({
				id: "msgbatch_1",
				type: "message_batch",
				processing_status: "ended",
				results_url: "https://api.anthropic.com/v1/messages/batches/msgbatch_1/results",
			});
		/** The batch's one result, for this interview. */
		if (pathname === "/v1/messages/batches/msgbatch_1/results")
			return new Response(
				JSON.stringify({
					custom_id: INTERVIEW,
					result: { type: "succeeded", message: message(answer) },
				}),
			);
		throw new Error(`Unexpected request to ${pathname}`);
	});
	return posted;
}

/**
 * Stands in for the APIs an email reaches: Cloudflare accepts what is sent, Clerk names the
 * organisation, and every other request, for the candidate, finds Galal.
 */
function serveEmailApis() {
	return vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
		if (String(url) === SEND_URL) return Response.json({ result: { message_id: "msg_1" } });
		if (String(url).includes("/organizations/")) return Response.json({ name: "Xhire" });
		return Response.json([
			{
				id: "8a4e1f03-2b6c-4d9e-a5f7-1c3b5d7e9f0a",
				first_name: "Galal",
				last_name: null,
				primary_email_address_id: "idn_1",
				email_addresses: [{ id: "idn_1", email_address: "galal@xhire.net" }],
			},
		]);
	});
}

/** Galal's application, read as the workflow reads it, his CV in the bucket. */
async function galal(): Promise<Applicant> {
	const applicant = await loadApplication(await application({ linkedin: "galal" }));
	put(applicant.cvKey, pdf({ pages: [["Galal Ahmed", "Backend Engineer at Paymob"]] }));
	return applicant;
}

/** What analysis found about him, with the texts Clef read kept in the bucket. */
async function analyze({ applicationId }: Applicant): Promise<void> {
	const base = { applicationId, version: 1, createdAt: NOW };
	await models.analyses.save({ ...base, source: "cv", report: cvReport });
	await models.analyses.save({ ...base, source: "linkedin", report: linkedinReport });
	await models.analyses.save({ ...base, source: "github", report: githubReport });
	put(
		"applications/0b6f/analysis/prompts/linkedin/prompt.txt",
		new TextEncoder().encode("Headline: Payments engineer"),
	);
	put(
		"applications/0b6f/analysis/prompts/github/pick/prompt.txt",
		new TextEncoder().encode("## Repository 1: ledger"),
	);
}

/** The settings the activities read: the bucket's, Anthropic's, Clerk's and Cloudflare's. */
beforeAll(() => {
	stubEnv();
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
	vi.stubEnv("CLERK_SECRET_KEY", "sk_test");
	vi.stubEnv("CLOUDFLARE_API_TOKEN", "cf_test");
	vi.stubEnv("LIVEKIT_API_KEY", "devkey");
	vi.stubEnv("LIVEKIT_API_SECRET", "secret");
});

/** A database of its own for each test. */
beforeEach(() => {
	memoryDb();
	listEgress.mockReset();
});

/** Undoes each test's stand-ins for `fetch`. */
afterEach(() => {
	vi.restoreAllMocks();
});

/** Undoes the settings once the file's tests are done. */
afterAll(() => {
	vi.unstubAllEnvs();
});

describe("sendInterviewReminder", () => {
	it.each([
		["screening", "start", "interview/screening"],
		["screening", "resume", "interview/screening"],
		["technical", "start", "interview/technical"],
		["technical", "resume", "interview/technical"],
	] as const)("emails a %s reminder to %s, linking to its page", async (kind, type, page) => {
		const applicationId = await application({ linkedin: null, locale: "en" });
		const fetch = serveEmailApis();

		await sendInterviewReminder({ applicationId, kind, type });

		const rendered = await renderEmail({
			template: "interview-reminder",
			kind,
			type,
			locale: "en",
			name: "Galal",
			role: "Senior Backend Engineer",
			company: "Xhire",
			link: `${HOSTS_BY_ENVIRONMENT.development.appUrlByDeployment.main}/c/applications/${applicationId}/${page}`,
		});
		const call = fetch.mock.calls.find(([url]) => String(url) === SEND_URL);
		if (call === undefined) throw new Error("no email was sent");
		const [, init] = call;
		expect(JSON.parse(String(init?.body))).toMatchObject({
			to: "galal@xhire.net",
			subject: rendered.subject,
			html: rendered.html,
			text: rendered.text,
		});
	});
});

describe("sendInterviewInvitation", () => {
	it.each([
		["screening", "interview/screening"],
		["technical", "interview/technical"],
	] as const)(
		"emails the candidate about the job, in their language, linking to the %s interview",
		async (kind, page) => {
			const applicationId = await application({ linkedin: null, locale: "en" });
			const fetch = serveEmailApis();

			await sendInterviewInvitation({ applicationId, kind });

			const rendered = await renderEmail({
				template: "interview-invitation",
				kind,
				locale: "en",
				name: "Galal",
				role: "Senior Backend Engineer",
				company: "Xhire",
				link: `${HOSTS_BY_ENVIRONMENT.development.appUrlByDeployment.main}/c/applications/${applicationId}/${page}`,
			});
			const call = fetch.mock.calls.find(([url]) => String(url) === SEND_URL);
			if (call === undefined) throw new Error("no email was sent");
			const [, init] = call;
			expect(JSON.parse(String(init?.body))).toMatchObject({
				to: "galal@xhire.net",
				subject: rendered.subject,
				html: rendered.html,
				text: rendered.text,
			});
			expect(rendered.text).toContain(page);
		},
	);
});

describe("readPlanSources", () => {
	it("gives the job, his CV, the texts Clef read, and what analysis found", async () => {
		const applicant = await galal();
		await analyze(applicant);

		const message = await readPlanSources({ applicant, now: NOW });

		expect(message).toContain("Role: Senior Backend Engineer");
		expect(message).toContain("Galal Ahmed\nBackend Engineer at Paymob");
		expect(message).toContain("Headline: Payments engineer");
		expect(message).toContain("## Repository 1: ledger");
		expect(message).toContain("- flag gap: from 2020-06, to 2021-04, months 10");
	});

	it("says what is missing when nothing was analyzed", async () => {
		const message = await readPlanSources({ applicant: await galal(), now: NOW });

		expect(message).toContain("(no LinkedIn)");
		expect(message).toContain("- not analyzed");
	});
});

describe("storePlanPrompt", () => {
	it("keeps the text Sonnet reads under the key the workflow names, and the schema it answers in beside it", async () => {
		await storePlanPrompt({
			kind: "screening",
			prompt: PLAN.prompt(PLANNED),
			schema: PLAN.schema(PLANNED),
			text: "# Job",
		});

		expect(text(PLAN.prompt(PLANNED))).toBe("# Job");
		const schema = text(PLAN.schema(PLANNED));
		if (schema === null) throw new Error("The schema was not kept");
		expect(JSON.parse(schema)).toEqual(buildOutputFormat(PlanSchema).schema);
	});
});

describe("askForPlan", () => {
	/** askForPlan run as Temporal runs an activity, where it heartbeats as Sonnet's answer streams. */
	function askInActivity(args: Parameters<typeof askForPlan>[0]) {
		return new MockActivityEnvironment().run(askForPlan, args);
	}

	it("asks Sonnet with the cached instructions, and reads and reviews its answer", async () => {
		const posted = serve(plan());

		const asked = await askInActivity({
			interviewId: INTERVIEW,
			message: "# Job\n\nGalal",
			feedback: null,
			requestKey: REQUEST,
		});

		expect(asked).toEqual({
			kind: "answered",
			checked: { answer: plan(), failed: [], tokens: TOKENS },
		});
		const [request] = posted;
		// The whole request, as sent: what the test reads of the body, and the rest of it.
		expect(JSON.parse(kept(REQUEST))).toMatchObject({ ...request, max_tokens: 16_000 });
		expect(request?.model).toBe("claude-sonnet-5-5");
		expect(request?.system.at(0)?.cache_control).toEqual({ type: "ephemeral" });
		expect(request?.output_config).toMatchObject({
			effort: "medium",
			format: { type: "json_schema" },
		});
		expect(request?.messages).toEqual([sourcesMessage("# Job\n\nGalal")]);
	});

	it("names the rules a plan breaks", async () => {
		const checks = {
			...plan().checks,
			grounded: { rationale: "The AI question is generic.", isSatisfied: false },
		};
		serve(plan({ checks }));

		const asked = await askInActivity({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: null,
			requestKey: REQUEST,
		});

		expect(asked).toMatchObject({
			kind: "answered",
			checked: { failed: [{ key: "grounded", rationale: "The AI question is generic." }] },
		});
	});

	it("asked again, shows Sonnet its last plan and the rules it broke, in the first request's schema", async () => {
		const failed = [{ key: "grounded", rationale: "The AI question is generic." }];
		const posted = serve(plan());

		const first = await askInActivity({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: null,
			requestKey: REQUEST,
		});
		const again = await askInActivity({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: { answer: plan(), failed },
			requestKey: REQUEST_AGAIN,
		});

		expect(first).toEqual(again);
		const [asked, askedAgain] = posted;
		expect(askedAgain?.messages).toEqual([
			sourcesMessage("# Job"),
			{ role: "assistant", content: JSON.stringify(plan()) },
			{ role: "user", content: revision.render({ failed }) },
		]);
		// The same schema, so the grammar Claude compiles grows with nothing the last plan broke.
		expect(askedAgain?.output_config).toEqual(asked?.output_config);
		// Each attempt's request is kept under its own key.
		expect(JSON.parse(kept(REQUEST_AGAIN))).toMatchObject({ ...askedAgain });
	});

	it("keeps the request even when Claude refuses it, for debugging", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue(
			Response.json(
				{ type: "error", error: { type: "invalid_request_error", message: "Grammar too large" } },
				{ status: 400 },
			),
		);

		const asking = askInActivity({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: null,
			requestKey: REQUEST,
		});

		await expect(asking).rejects.toMatchObject({ type: "ClaudeRequestRejected" });
		expect(JSON.parse(kept(REQUEST))).toMatchObject({
			messages: [sourcesMessage("# Job")],
		});
	});
});

describe("collectPlan", () => {
	it("reads and reviews the answer of a batch that has ended", async () => {
		serve(plan());

		expect(await collectPlan({ batchId: BATCH_ID })).toEqual({
			answer: plan(),
			failed: [],
			tokens: TOKENS,
		});
	});
});

describe("storePlan", () => {
	it("keeps the plan under the key the workflow names, as the agent reads it", async () => {
		const stored = {
			version: 1,
			model: "claude-sonnet-5-5",
			prompt: PLAN.prompt(PLANNED),
			createdAt: NOW,
			sections: callPlan(plan()),
			plan: plan(),
		};
		const key = storage.applications.interviews.screening.plan(PLANNED);

		await storePlan({ key, plan: stored });

		const kept = text(key);
		if (kept === null) throw new Error("the plan should be kept");
		expect(StoredPlanSchema.parse(JSON.parse(kept))).toEqual(stored);
	});
});

describe("saveInterview, endInterview, expireInterview", () => {
	it("invite the candidate in D1, with the plan's sections, then end the interview, or expire it", async () => {
		const { applicationId } = await galal();
		const invitation: Omit<NewInterview, "id" | "sections"> = {
			applicationId,
			kind: "screening",
			plan: "interviews/0b6f/plan.json",
			invitedAt: NOW,
			expiresAt: NOW + 1,
		};
		const ended = newInterviewId();
		const call = callPlan(plan());
		const sections = callSections(call, {
			section: newSectionId,
			question: newInterviewQuestionId,
		});
		await saveInterview({ ...invitation, id: ended, sections });

		expect((await models.interviews.readSections(ended)).map(({ name }) => name)).toEqual(
			call.map(({ name }) => name),
		);
		await endInterview({ id: ended, reason: "covered", endedAt: NOW });

		expect(await models.interviews.get(ended)).toMatchObject({
			status: "completed",
			endReason: "covered",
		});
	});
});

describe("awaitRecordings", () => {
	it("returns once none of the room's recordings runs", async () => {
		listEgress.mockResolvedValue([]);

		await expect(awaitRecordings(INTERVIEW)).resolves.toBeUndefined();
		expect(listEgress).toHaveBeenCalledWith({ roomName: INTERVIEW, active: true });
	});

	it("fails so it is tried again while one runs", async () => {
		listEgress.mockResolvedValue([{ egressId: "EG_1" }]);

		const awaited = await safe(awaitRecordings(INTERVIEW));

		expect(awaited.error()).toMatchObject({ type: "RecordingsPending", nonRetryable: false });
	});
});

describe("saveVideo", () => {
	it("keeps the key of the interview's video, however often it is saved", async () => {
		const applicationId = await application({ linkedin: null });
		await models.interviews.invite({
			id: INTERVIEW,
			applicationId,
			kind: "screening",
			plan: storage.applications.interviews.screening.plan(applicationId),
			invitedAt: 0,
			expiresAt: EXPIRES_AT,
			sections: [],
		});
		const video = storage.applications.interviews.video.final(
			storage.applications.interviews.screening.calls.folder(applicationId),
		);

		await saveVideo({ id: INTERVIEW, video });
		await saveVideo({ id: INTERVIEW, video });

		expect(await models.interviews.get(INTERVIEW)).toMatchObject({ video });
	});
});
