import { localBucket } from "@test/bucket";
import { application, memoryDb } from "@test/db";
import { cvReport, githubReport, linkedinReport, plan } from "@test/interview/fixtures";
import { pdf } from "@test/pdf";
import { models } from "@xhire/db/node";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { type Applicant, loadApplication } from "@/activities/application";
import { collectPlan, planKey, requestPlan, StoredPlanSchema } from "@/activities/interview";
import type { Plan } from "@/interview/plan";

/** The local bucket the engine reads and writes, set before the first read. */
const { dir, put, text } = localBucket("xhire");

/** 2026-10-18, as the workflow's clock gives it. */
const NOW = Date.UTC(2026, 9, 18);

const INTERVIEW = "7c1e5a2b-9d4f-4e8a-b6c3-2f1d0e9a8b7c";

/** What the stand-in API bills for each answer. */
const USAGE = {
	input_tokens: 9_000,
	output_tokens: 3_000,
	cache_creation_input_tokens: 1_500,
	cache_read_input_tokens: 0,
};

/** Sonnet's answer, writing `answer` as the plan. */
function message(answer: Plan) {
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

/** The request the client posts to the Messages API, as far as these tests read it. */
const PostedSchema = z.object({
	model: z.string(),
	system: z.array(z.object({ text: z.string(), cache_control: z.object({ type: z.string() }) })),
	messages: z.array(z.object({ role: z.string(), content: z.string() })),
	output_config: z.object({ effort: z.string(), format: z.object({ type: z.string() }) }),
});

/**
 * Stands in for the Anthropic API: the Messages API answers with `answer`, a batch has ended
 * with it. Returns the bodies posted to the Messages API, which fill as they come.
 */
function serve(answer: Plan): z.infer<typeof PostedSchema>[] {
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

/** What screening found about her, with the texts Clef read kept in the bucket. */
async function screen({ applicationId }: Applicant): Promise<void> {
	const base = { applicationId, version: 1, createdAt: NOW };
	await models.screenings.save({ ...base, source: "cv", report: cvReport });
	await models.screenings.save({ ...base, source: "linkedin", report: linkedinReport });
	await models.screenings.save({ ...base, source: "github", report: githubReport });
	put("prompts/0b6f/linkedin.txt", new TextEncoder().encode("Headline: Payments engineer"));
	put("prompts/0b6f/github/pick.txt", new TextEncoder().encode("## Repository 1: ledger"));
}

beforeAll(() => {
	vi.stubEnv("R2_BUCKET", "xhire");
	vi.stubEnv("R2_DIR", dir);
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

describe("requestPlan", () => {
	it("asks Sonnet with the cached instructions and her sources, and keeps the plan", async () => {
		const applicant = await sara();
		await screen(applicant);
		const posted = serve(plan());

		const planned = await requestPlan({ applicant, interviewId: INTERVIEW, now: NOW });

		const prompt = `prompts/${applicant.applicationId}/interviews/${INTERVIEW}/plan.txt`;
		expect(planned).toEqual({
			kind: "planned",
			key: planKey(applicant.applicationId, INTERVIEW),
			request: {
				model: "claude-sonnet-5-5",
				mode: "direct",
				prompt,
				inputTokens: 9_000,
				outputTokens: 3_000,
				cacheWriteTokens: 1_500,
				cacheReadTokens: 0,
			},
		});

		const [request] = posted;
		expect(request?.model).toBe("claude-sonnet-5-5");
		expect(request?.system.at(0)?.cache_control).toEqual({ type: "ephemeral" });
		expect(request?.output_config).toMatchObject({
			effort: "medium",
			format: { type: "json_schema" },
		});
		const sent = request?.messages.at(0)?.content;
		expect(sent).toContain("Sara Ahmed\nBackend Engineer at Paymob");
		expect(sent).toContain("Headline: Payments engineer");
		expect(sent).toContain("## Repository 1: ledger");
		expect(sent).toContain("- flag gap: from 2020-06, to 2021-04, months 10");
		expect(text(prompt)).toBe(sent);

		const kept = text(planKey(applicant.applicationId, INTERVIEW));
		if (kept === null) throw new Error("the plan should be kept");
		expect(StoredPlanSchema.parse(JSON.parse(kept))).toEqual({
			version: 1,
			model: "claude-sonnet-5-5",
			prompt,
			createdAt: NOW,
			plan: plan(),
		});
	});

	it("writes the plan from what there is, when nothing was screened", async () => {
		const applicant = await sara();
		const posted = serve(plan());

		expect(await requestPlan({ applicant, interviewId: INTERVIEW, now: NOW })).toMatchObject({
			kind: "planned",
		});
		const sent = posted.at(0)?.messages.at(0)?.content;
		expect(sent).toContain("(no LinkedIn)");
		expect(sent).toContain("- not screened");
	});

	it("rejects a plan that breaks a rule, with the rules it broke, and keeps nothing", async () => {
		const applicant = await sara();
		const checks = {
			...plan().checks,
			grounded: { rationale: "The AI question is generic.", isSatisfied: false },
		};
		serve(plan({ checks }));

		const rejected = await requestPlan({ applicant, interviewId: INTERVIEW, now: NOW });

		expect(rejected).toMatchObject({
			kind: "rejected",
			failed: [{ key: "grounded", rationale: "The AI question is generic." }],
			request: { model: "claude-sonnet-5-5", mode: "direct" },
		});
		expect(text(planKey(applicant.applicationId, INTERVIEW))).toBeNull();
	});
});

describe("collectPlan", () => {
	it("keeps the plan its batch answered, as a batched request", async () => {
		const { applicationId } = await sara();
		serve(plan());

		const planned = await collectPlan({
			batchId: "msgbatch_1",
			applicationId,
			interviewId: INTERVIEW,
			now: NOW,
		});

		expect(planned).toMatchObject({
			kind: "planned",
			key: planKey(applicationId, INTERVIEW),
			request: {
				mode: "batch",
				prompt: `prompts/${applicationId}/interviews/${INTERVIEW}/plan.txt`,
			},
		});
		expect(text(planKey(applicationId, INTERVIEW))).not.toBeNull();
	});
});
