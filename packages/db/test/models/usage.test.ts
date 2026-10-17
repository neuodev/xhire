import { newOrgId } from "@test/fixtures";
import { candidate, job } from "@test/seed";
import { describe, expect, it } from "vitest";

import { db } from "@/db";
import { Applications } from "@/models/applications";
import { Usage } from "@/models/usage";
import { type ModelUsage, ModelUsageSchema } from "@/schemas/usage";

const applications = new Applications();
const usage = new Usage();

/** A fresh application, and the organisation and job it is to. */
async function application() {
	const { userId, cv } = await candidate();
	const orgId = newOrgId();
	const open = await job(orgId);
	const salary = { salaryMin: 20000, salaryMax: 30000 };
	const applied = await applications.apply({ userId, jobId: open.id, cvId: cv.id, salary });
	if (applied === null) throw new Error("the candidate should have applied");
	return { orgId, jobId: open.id, applicationId: applied.id };
}

/** Clef picking a candidate's repositories: 26,050 input tokens at $0.24 per million. */
function pick(ids: Awaited<ReturnType<typeof application>>): ModelUsage {
	return {
		id: crypto.randomUUID(),
		...ids,
		phase: "screening",
		task: "github-pick",
		provider: "cloudflare",
		model: "clef",
		inputTokens: 26_050,
		outputTokens: 0,
		cacheWriteTokens: 0,
		cacheReadTokens: 0,
		inputPrice: 0.24,
		outputPrice: 0,
		cacheWritePrice: 0,
		cacheReadPrice: 0,
		costUsd: 0.006252,
		prompt: `prompts/${ids.applicationId}/github/pick.txt`,
		createdAt: 1,
	};
}

describe("Usage", () => {
	it("records each request to a model, and reads an application's back, oldest first", async () => {
		const ids = await application();
		const sonnet: ModelUsage = {
			...pick(ids),
			id: crypto.randomUUID(),
			task: "github-repository",
			provider: "anthropic",
			model: "claude-sonnet-5-5",
			inputTokens: 1_000,
			outputTokens: 500,
			cacheWriteTokens: 2_000,
			cacheReadTokens: 10_000,
			inputPrice: 2,
			outputPrice: 10,
			cacheWritePrice: 2.5,
			cacheReadPrice: 0.2,
			costUsd: 0.014,
			createdAt: 2,
		};

		await usage.record([sonnet, pick(ids)]);

		expect(await usage.ofApplication(ids.applicationId)).toEqual([
			expect.objectContaining({ task: "github-pick", model: "clef" }),
			sonnet,
		]);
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

	it("records nothing for no request, and refuses a task it does not know", async () => {
		const ids = await application();

		await usage.record([]);
		expect(await usage.ofApplication(ids.applicationId)).toEqual([]);

		const unknown = { ...pick(ids), task: "interview" };
		expect(ModelUsageSchema.safeParse(unknown).success).toBe(false);
	});
});
