import { type Applied, application } from "@test/seed";
import { newUsageId } from "@xhire/common";
import { times } from "remeda";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Usage } from "@/models/usage";
import { type ModelUsage, ModelUsageSchema } from "@/schemas/usage";

const usage = new Usage();

/** Clef picking a candidate's repositories: 26,050 input tokens at $0.24 per million. */
function pick({ orgId, jobId, applicationId }: Applied): ModelUsage {
	return {
		id: newUsageId(),
		orgId,
		jobId,
		applicationId,
		sessionId: null,
		phase: "analysis",
		task: "github-pick",
		provider: "cloudflare",
		model: "clef",
		mode: "direct",
		inputTokens: 26_050,
		outputTokens: 0,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
		audioMs: 0,
		characters: 0,
		inputPrice: 0.24,
		outputPrice: 0,
		cacheWritePrice: 0,
		cacheReadPrice: 0,
		audioPrice: 0,
		characterPrice: 0,
		costUsd: 0.006252,
		prompt: `prompts/${applicationId}/github/pick.txt`,
		createdAt: 1,
	};
}

describe("Usage", () => {
	it("records each request to a model, and reads an application's back, oldest first", async () => {
		const ids = await application();
		// Batched: the list prices, and half of what they come to, (2,000 + 5,000 + 5,000 +
		// 2,000) / 1,000,000 × 0.5 = $0.007.
		const sonnet: ModelUsage = {
			...pick(ids),
			id: newUsageId(),
			task: "github-repository",
			provider: "anthropic",
			model: "claude-sonnet-5-5",
			mode: "batch",
			inputTokens: 1_000,
			outputTokens: 500,
			cacheWriteTokens: 2_000,
			cacheReadTokens: 10_000,
			inputPrice: 2,
			outputPrice: 10,
			cacheWritePrice: 2.5,
			cacheReadPrice: 0.2,
			costUsd: 0.007,
			createdAt: 2,
		};

		await usage.record([sonnet, pick(ids)]);

		expect(await usage.ofApplication(ids.applicationId)).toEqual([
			expect.objectContaining({ task: "github-pick", model: "clef" }),
			sonnet,
		]);
	});

	it("refuses a phase, provider or mode that is not ours: the table itself no longer does", async () => {
		const ids = await application();
		const row = pick(ids);
		const refused = (field: string) =>
			expect(usage.record([{ ...row, [field]: "not-ours" }])).rejects.toThrow();

		await refused("phase");
		await refused("provider");
		await refused("mode");
		expect(await usage.ofApplication(ids.applicationId)).toEqual([]);
	});

	it("records a request once, however many times it is recorded, as a retry would", async () => {
		const ids = await application();
		const request = pick(ids);

		await usage.record([request]);
		await usage.record([request, { ...request, inputTokens: 1 }]);

		expect(await usage.ofApplication(ids.applicationId)).toEqual([request]);
	});

	it("keeps a request's cost, unlinked, once its application is deleted", async () => {
		const ids = await application();
		const request = pick(ids);
		await usage.record([request]);

		await db.deleteFrom("applications").where("id", "=", ids.applicationId).execute();

		const kept = await db
			.selectFrom("modelUsage")
			.selectAll()
			.where("id", "=", request.id)
			.executeTakeFirstOrThrow();
		expect(ModelUsageSchema.parse(kept)).toEqual({ ...request, applicationId: null });
	});

	it("records more requests than one statement binds: an analysis's 9, at 26 columns each", async () => {
		const ids = await application();
		/** 9 requests × 26 columns = 234 parameters: more than D1's 100, as the analysis that failed sent. */
		const requests = times(9, (position) => ({
			...pick(ids),
			id: newUsageId(),
			createdAt: position,
		}));

		await usage.record(requests);

		expect(await usage.ofApplication(ids.applicationId)).toEqual(requests);
	});

	it("records nothing for no request, and refuses a task or a mode it does not know", async () => {
		const ids = await application();

		await usage.record([]);
		expect(await usage.ofApplication(ids.applicationId)).toEqual([]);

		expect(ModelUsageSchema.safeParse({ ...pick(ids), task: "interview" }).success).toBe(false);
		expect(ModelUsageSchema.safeParse({ ...pick(ids), mode: "stream" }).success).toBe(false);
	});

	it("records a request evaluating the assessment in its own phase", async () => {
		const ids = await application();
		const evaluation: ModelUsage = {
			...pick(ids),
			phase: "assessment",
			task: "assessment",
			prompt: `prompts/${ids.applicationId}/assessment.txt`,
		};

		await usage.record([evaluation]);

		expect(await usage.ofApplication(ids.applicationId)).toEqual([evaluation]);
	});

	it("records a request evaluating the screening interview in the interview's phase", async () => {
		const ids = await application();
		const evaluation: ModelUsage = {
			...pick(ids),
			phase: "interview",
			task: "screening-evaluation",
			prompt: `prompts/${ids.applicationId}/interviews/evaluation.txt`,
		};

		await usage.record([evaluation]);

		expect(await usage.ofApplication(ids.applicationId)).toEqual([evaluation]);
	});

	it("records the interview's plan, batched, in its own phase", async () => {
		const ids = await application();
		const plan: ModelUsage = {
			...pick(ids),
			phase: "interview",
			task: "interview-plan",
			provider: "anthropic",
			model: "claude-sonnet-5-5",
			mode: "batch",
			prompt: `prompts/${ids.applicationId}/interviews/7c1e/plan.txt`,
		};

		await usage.record([plan]);

		expect(await usage.ofApplication(ids.applicationId)).toEqual([plan]);
	});

	it("records a call's voice models by what they hear and say, under the interview", async () => {
		const ids = await application();
		const none = { inputTokens: 0, inputPrice: 0, prompt: null };
		// 90,000 / 60,000 × $0.0065 = $0.00975 of listening.
		const heard: ModelUsage = {
			...pick(ids),
			...none,
			phase: "interview",
			task: "screening-interview",
			provider: "elevenlabs",
			model: "elevenlabs/scribe-v2-realtime",
			audioMs: 90_000,
			audioPrice: 0.0065,
			costUsd: 0.00975,
			createdAt: 1,
		};
		// 250 / 1,000 × $0.04 = $0.01 of speech.
		const said: ModelUsage = {
			...heard,
			id: newUsageId(),
			task: "technical-interview",
			provider: "elevenlabs",
			model: "elevenlabs/eleven-v4-turbo",
			audioMs: 0,
			audioPrice: 0,
			characters: 250,
			characterPrice: 0.04,
			costUsd: 0.01,
			createdAt: 2,
		};

		await usage.record([said, heard]);

		expect(await usage.ofApplication(ids.applicationId)).toEqual([heard, said]);
	});
});
