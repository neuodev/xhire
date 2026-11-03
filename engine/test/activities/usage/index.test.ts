import { application, memoryDb } from "@test/db";
import { newUsageId } from "@xhire/common";
import { models } from "@xhire/db/node";
import type { ModelUsage } from "@xhire/db/schemas";
import { beforeAll, describe, expect, it } from "vitest";

import { loadApplication } from "@/activities/application";
import { recordUsage } from "@/activities/usage";

beforeAll(() => {
	memoryDb();
});

describe("recordUsage", () => {
	it("records each request's cost, readable back through the models, once however often", async () => {
		const { applicationId, orgId, jobId } = await loadApplication(
			await application({ linkedin: null }),
		);
		const request: ModelUsage = {
			id: newUsageId(),
			orgId,
			jobId,
			applicationId,
			sessionId: null,
			phase: "screening",
			task: "cv",
			provider: "cloudflare",
			model: "clef",
			mode: "direct",
			inputTokens: 4_526,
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
			costUsd: 0.00108624,
			prompt: `prompts/${applicationId}/cv.txt`,
			createdAt: 1,
		};

		await recordUsage([request]);
		await recordUsage([request]);

		expect(await models.usage.ofApplication(applicationId)).toEqual([request]);
	});
});
