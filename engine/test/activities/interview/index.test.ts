import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { cvReport, githubReport, linkedinReport, plan } from "@test/interview/fixtures";
import { pdf } from "@test/pdf";
import {
	InterviewIdSchema,
	newInterviewId,
	newInterviewQuestionId,
	newSectionId,
} from "@xhire/common";
import { models } from "@xhire/db/node";
import type { NewInterview } from "@xhire/db/schemas";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { type Applicant, loadApplication } from "@/activities/application";
import {
	askForPlan,
	collectPlan,
	endInterview,
	expireInterview,
	readPlanSources,
	saveInterview,
	storePlan,
	storePlanPrompt,
} from "@/activities/interview";
import { outputFormat } from "@/clients/anthropic";
import { callPlan, callSections, PlanSchema, StoredPlanSchema } from "@/interview/screening/plan";
import { revision } from "@/interview/shared";

/** The local bucket the engine reads and writes, set before the first read. */
const { put, text, stubEnv } = await localBucket("xhire");

/** 2026-10-18, as the workflow's clock gives it. */
const NOW = Date.UTC(2026, 9, 18);

const INTERVIEW = InterviewIdSchema.parse("7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c");

/** Where the plan's first and second requests are kept, as the workflow names them. */
const REQUEST = "prompts/0b6f/interviews/7c1e/plan-attempt-1.request.json";
const REQUEST_AGAIN = "prompts/0b6f/interviews/7c1e/plan-attempt-2.request.json";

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
	model: z.string(),
	system: z.array(z.object({ text: z.string(), cache_control: z.object({ type: z.string() }) })),
	messages: z.array(z.object({ role: z.string(), content: z.unknown() })),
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
		if (pathname === "/v1/messages") {
			posted.push(PostedSchema.parse(JSON.parse(String(init?.body))));
			return Response.json(message(answer));
		}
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
					result: { type: "succeeded", message: message(answer) },
				}),
			);
		throw new Error(`Unexpected request to ${pathname}`);
	});
	return posted;
}

/** Sara's application, read as the workflow reads it, her CV in the bucket. */
async function sara(): Promise<Applicant> {
	const applicant = await loadApplication(await application({ linkedin: "sara" }));
	put(applicant.cv, pdf({ pages: [["Sara Ahmed", "Backend Engineer at Paymob"]] }));
	return applicant;
}

/** What analysis found about her, with the texts Clef read kept in the bucket. */
async function screen({ applicationId }: Applicant): Promise<void> {
	const base = { applicationId, version: 1, createdAt: NOW };
	await models.screenings.save({ ...base, source: "cv", report: cvReport });
	await models.screenings.save({ ...base, source: "linkedin", report: linkedinReport });
	await models.screenings.save({ ...base, source: "github", report: githubReport });
	put("prompts/0b6f/linkedin.txt", new TextEncoder().encode("Headline: Payments engineer"));
	put("prompts/0b6f/github/pick.txt", new TextEncoder().encode("## Repository 1: ledger"));
}

beforeAll(() => {
	stubEnv();
	vi.stubEnv("ANTHROPIC_API_KEY", "anthropic-key");
	vi.stubEnv("ANTHROPIC_MODE", "direct");
});

beforeEach(() => {
	memoryDb();
});

afterEach(() => {
	vi.restoreAllMocks();
});

afterAll(() => {
	vi.unstubAllEnvs();
});

describe("readPlanSources", () => {
	it("gives the job, her CV, the texts Clef read, and what screening found", async () => {
		const applicant = await sara();
		await screen(applicant);

		const message = await readPlanSources({ applicant, now: NOW });

		expect(message).toContain("Role: Senior Backend Engineer");
		expect(message).toContain("Sara Ahmed\nBackend Engineer at Paymob");
		expect(message).toContain("Headline: Payments engineer");
		expect(message).toContain("## Repository 1: ledger");
		expect(message).toContain("- flag gap: from 2020-06, to 2021-04, months 10");
	});

	it("says what is missing when nothing was screened", async () => {
		const message = await readPlanSources({ applicant: await sara(), now: NOW });

		expect(message).toContain("(no LinkedIn)");
		expect(message).toContain("- not screened");
	});
});

describe("storePlanPrompt", () => {
	it("keeps the text Sonnet reads under the key the workflow names, and the schema it answers in next to it", async () => {
		await storePlanPrompt({ key: "prompts/0b6f/interviews/7c1e/plan.txt", text: "# Job" });

		expect(text("prompts/0b6f/interviews/7c1e/plan.txt")).toBe("# Job");
		const schema = text("prompts/0b6f/interviews/7c1e/plan.schema.json");
		if (schema === null) throw new Error("The schema was not kept");
		expect(JSON.parse(schema)).toEqual(outputFormat(PlanSchema).schema);
	});
});

describe("askForPlan", () => {
	it("asks Sonnet with the cached instructions, and reads and reviews its answer", async () => {
		const posted = serve(plan());

		const asked = await askForPlan({
			interviewId: INTERVIEW,
			message: "# Job\n\nSara",
			feedback: null,
			requestKey: REQUEST,
		});

		expect(asked).toEqual({
			kind: "answered",
			answer: { plan: plan(), failed: [], tokens: TOKENS },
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
		expect(request?.messages).toEqual([sourcesMessage("# Job\n\nSara")]);
	});

	it("names the rules a plan breaks", async () => {
		const checks = {
			...plan().checks,
			grounded: { rationale: "The AI question is generic.", isSatisfied: false },
		};
		serve(plan({ checks }));

		const asked = await askForPlan({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: null,
			requestKey: REQUEST,
		});

		expect(asked).toMatchObject({
			kind: "answered",
			answer: { failed: [{ key: "grounded", rationale: "The AI question is generic." }] },
		});
	});

	it("asked again, shows Sonnet its last plan and the rules it broke, in the first request's schema", async () => {
		const failed = [{ key: "grounded", rationale: "The AI question is generic." }];
		const posted = serve(plan());

		const first = await askForPlan({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: null,
			requestKey: REQUEST,
		});
		const again = await askForPlan({
			interviewId: INTERVIEW,
			message: "# Job",
			feedback: { plan: plan(), failed },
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

		const asking = askForPlan({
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

		expect(await collectPlan({ batchId: "msgbatch_1" })).toEqual({
			plan: plan(),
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
			prompt: "prompts/0b6f/interviews/7c1e/plan.txt",
			createdAt: NOW,
			sections: callPlan(plan()),
			plan: plan(),
		};

		await storePlan({ key: "interviews/0b6f/7c1e/plan.json", plan: stored });

		const kept = text("interviews/0b6f/7c1e/plan.json");
		if (kept === null) throw new Error("the plan should be kept");
		expect(StoredPlanSchema.parse(JSON.parse(kept))).toEqual(stored);
	});
});

describe("saveInterview, endInterview, expireInterview", () => {
	it("invite the candidate in D1, with the plan's sections, then end the interview, or expire it", async () => {
		const { applicationId } = await sara();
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

		expect((await models.interviews.sections(ended)).map(({ name }) => name)).toEqual(
			call.map(({ name }) => name),
		);
		await endInterview({ id: ended, reason: "covered", endedAt: NOW });

		expect(await models.interviews.get(ended)).toMatchObject({
			status: "completed",
			endReason: "covered",
		});

		const other = await loadApplication(await application({ linkedin: "omar" }));
		const expired = newInterviewId();
		await saveInterview({
			...invitation,
			applicationId: other.applicationId,
			id: expired,
			sections: [],
		});
		expect(await expireInterview({ id: expired, endedAt: NOW + 1 })).toBeNull();
		expect(await models.interviews.get(expired)).toMatchObject({ status: "expired" });
	});

	it("leaves an interview the agent ended completed, and gives why it ended", async () => {
		const { applicationId } = await sara();
		const id = newInterviewId();
		await saveInterview({
			id,
			applicationId,
			kind: "screening",
			plan: "interviews/0b6f/plan.json",
			invitedAt: NOW,
			expiresAt: NOW + 1,
			sections: [],
		});
		await models.interviews.end({ id, reason: "out-of-time", endedAt: NOW });

		expect(await expireInterview({ id, endedAt: NOW + 1 })).toBe("out-of-time");
		expect(await models.interviews.get(id)).toMatchObject({ status: "completed" });
	});

	it("gives null for an interview that is gone", async () => {
		const id = newInterviewId();

		expect(await expireInterview({ id, endedAt: NOW })).toBeNull();
	});
});
